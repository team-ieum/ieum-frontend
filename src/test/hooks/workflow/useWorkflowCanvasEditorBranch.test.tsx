import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useWorkflowCanvasEditor } from '@/hooks/workflow/useWorkflowCanvasEditor'
import { nodeCatalogEntriesFixture } from '@/mocks/fixtures/nodeCatalog'
import type { WorkflowEdgeType, WorkflowNodeRole, WorkflowNodeType } from '@/types/workflow'
import { createWorkflowCanvasEdge } from '@/utils/workflow/mapWorkflowCanvas'
import { isWorkflowConnectionValid } from '@/utils/workflow/workflowConnection'

// 분기 노드의 출력 핸들 id = 엣지 conditionType 계약을 캔버스 편집 훅 기준으로 확인한다.

const createNode = (id: string, role: WorkflowNodeRole, x: number): WorkflowNodeType =>
	({ id, position: { x, y: 0 }, data: { role } }) as WorkflowNodeType

const nodes = [
	createNode('trigger', 'trigger', 0),
	createNode('branch', 'action', 300),
	createNode('action', 'action', 600),
	createNode('other', 'action', 900),
]
const slackEntry = nodeCatalogEntriesFixture.find(entry => entry.id === 'slack_bot.send_channel_message')!

const renderEditor = (initialEdges: WorkflowEdgeType[] = []) => {
	const onNodeAdd = vi.fn()
	const onEdgesCommit = vi.fn()
	const view = renderHook(() =>
		useWorkflowCanvasEditor({
			initialNodes: nodes,
			initialEdges,
			onNodePositionCommit: vi.fn(),
			onEdgesCommit,
			onNodeAdd,
			onNodesRemove: vi.fn(),
			confirmNodesDelete: vi.fn(),
		})
	)
	const canvas = document.createElement('div')
	canvas.getBoundingClientRect = () => ({ left: 0, top: 0, right: 2000, bottom: 1000, width: 2000, height: 1000 }) as DOMRect
	view.result.current.setCanvasElement(canvas)
	act(() =>
		view.result.current.onInit({
			screenToFlowPosition: position => position,
			setCenter: vi.fn(),
			getZoom: () => 1,
			deleteElements: vi.fn(),
		})
	)
	return { ...view, onNodeAdd, onEdgesCommit }
}

const edge = (id: string, source: string, target: string, conditionType: string | null) =>
	createWorkflowCanvasEdge({ source, target, conditionType }, id)

describe('useWorkflowCanvasEditor 분기 노드 연결', () => {
	it('분기 노드 출력 핸들에서 그린 연결은 그 핸들 id를 conditionType으로 저장한다', () => {
		const { result, onEdgesCommit } = renderEditor()

		act(() =>
			result.current.onConnect({ source: 'branch', target: 'action', sourceHandle: 'b_aaaa0001', targetHandle: null })
		)

		const [committed] = onEdgesCommit.mock.calls[0]
		expect(committed).toHaveLength(1)
		expect(committed[0]).toMatchObject({ source: 'branch', target: 'action', data: { conditionType: 'b_aaaa0001' } })
	})

	it('같은 두 노드도 다른 갈래로는 이을 수 있고 같은 갈래로는 다시 잇지 않는다', () => {
		const { result, onEdgesCommit } = renderEditor([edge('e1', 'branch', 'action', 'b_aaaa0001')])

		act(() => result.current.onConnect({ source: 'branch', target: 'action', sourceHandle: 'else', targetHandle: null }))
		act(() =>
			result.current.onConnect({ source: 'branch', target: 'action', sourceHandle: 'b_aaaa0001', targetHandle: null })
		)

		expect(onEdgesCommit).toHaveBeenCalledTimes(1)
		expect(result.current.edges.map(item => item.data?.conditionType)).toEqual(['b_aaaa0001', 'else'])
	})

	it('연결을 다른 갈래 핸들로 옮기면 conditionType을 그 핸들로 바꾸고 서버 id는 지킨다', () => {
		const original = createWorkflowCanvasEdge(
			{ id: 'server-1', source: 'branch', target: 'action', conditionType: 'b_aaaa0001' },
			'server-1'
		)
		const { result, onEdgesCommit } = renderEditor([original])

		act(() =>
			result.current.onReconnect(original, { source: 'branch', target: 'action', sourceHandle: 'else', targetHandle: null })
		)

		expect(onEdgesCommit.mock.calls[0][0][0]).toMatchObject({ data: { serverId: 'server-1', conditionType: 'else' } })
	})

	it('분기 노드 연결을 핸들 id가 없는 다른 노드로 옮기면 conditionType을 비운다', () => {
		const original = edge('e1', 'branch', 'action', 'b_aaaa0001')
		const { result, onEdgesCommit } = renderEditor([original])

		act(() =>
			result.current.onReconnect(original, { source: 'trigger', target: 'action', sourceHandle: null, targetHandle: null })
		)

		expect(onEdgesCommit.mock.calls[0][0][0]).toMatchObject({ source: 'trigger', data: { conditionType: null } })
	})

	it('다음 노드 추가에 핸들을 넘기면 그 갈래로 잇는다', () => {
		const { result, onNodeAdd } = renderEditor()

		act(() => result.current.addNextCatalogNode('branch', slackEntry, 'else'))

		const [added, edges] = onNodeAdd.mock.calls[0]
		expect(edges).toHaveLength(1)
		expect(edges[0]).toMatchObject({ source: 'branch', target: added.id, data: { conditionType: 'else' } })
	})

	// 지운 갈래 key를 가진 연결은 표시 단계에서 sourceHandle이 null이고, 도착 끝을 옮기면 ReactFlow가 그 null을 그대로 넘긴다.
	it('지운 갈래 key를 가진 연결의 도착 끝을 같은 key의 연결이 있는 노드로 옮기면 검사와 저장 모두 막는다', () => {
		const moved = edge('moved', 'branch', 'action', 'b_old0001')
		const existing = edge('existing', 'branch', 'other', 'b_old0001')
		const { result, onEdgesCommit } = renderEditor([moved, existing])
		const connection = { source: 'branch', target: 'other', sourceHandle: null, targetHandle: null }

		act(() => result.current.onReconnectStart({} as never, moved))
		expect(result.current.isValidConnection(connection)).toBe(false)
		act(() => result.current.onReconnect(moved, connection))

		expect(onEdgesCommit).not.toHaveBeenCalled()
	})

	it('지운 갈래 key를 가진 연결도 같은 key의 연결이 없는 노드로는 옮기고 원래 key를 지킨다', () => {
		const moved = edge('moved', 'branch', 'action', 'b_old0001')
		const { result, onEdgesCommit } = renderEditor([moved, edge('other-key', 'branch', 'other', 'b_aaaa0001')])
		const connection = { source: 'branch', target: 'other', sourceHandle: null, targetHandle: null }

		act(() => result.current.onReconnectStart({} as never, moved))
		expect(result.current.isValidConnection(connection)).toBe(true)
		act(() => result.current.onReconnect(moved, connection))

		const committed = onEdgesCommit.mock.calls[0][0] as WorkflowEdgeType[]
		expect(committed.find(item => item.id === 'moved')).toMatchObject({
			target: 'other',
			data: { conditionType: 'b_old0001' },
		})
	})

	it('핸들이 없는 분기 노드(null)를 넘기면 다음 노드를 붙이기만 하고 잇지 않는다', () => {
		const { result, onNodeAdd } = renderEditor()

		act(() => result.current.addNextCatalogNode('branch', slackEntry, null))

		expect(onNodeAdd).toHaveBeenCalledTimes(1)
		expect(onNodeAdd.mock.calls[0]).toHaveLength(1)
		expect(result.current.edges).toHaveLength(0)
	})

	it('연결을 옮긴 뒤 같은 연결을 다시 그려도 두 엣지의 id가 겹치지 않는다', () => {
		const { result } = renderEditor()

		act(() =>
			result.current.onConnect({ source: 'branch', target: 'action', sourceHandle: 'b_aaaa0001', targetHandle: null })
		)
		const [drawn] = result.current.edges
		act(() =>
			result.current.onReconnect(drawn, { source: 'branch', target: 'action', sourceHandle: 'else', targetHandle: null })
		)
		act(() =>
			result.current.onConnect({ source: 'branch', target: 'action', sourceHandle: 'b_aaaa0001', targetHandle: null })
		)

		const { edges } = result.current
		expect(edges.map(item => item.data?.conditionType)).toEqual(['else', 'b_aaaa0001'])
		expect(new Set(edges.map(item => item.id)).size).toBe(2)
	})

	it('핸들 옮김 표를 적용하면 캔버스 연결을 바꾸고 바뀐 목록을 돌려주되 편집 문서에는 직접 커밋하지 않는다', () => {
		const { result, onEdgesCommit } = renderEditor([
			edge('kept', 'branch', 'action', 'b_aaaa0002'),
			edge('removed', 'branch', 'trigger', 'b_aaaa0001'),
		])

		let returned: WorkflowEdgeType[] = []
		act(() => {
			returned = result.current.remapBranchEdges('branch', new Map([['b_aaaa0001', null]]))
		})

		expect(returned.map(item => item.id)).toEqual(['kept'])
		expect(result.current.edges.map(item => item.id)).toEqual(['kept'])
		expect(onEdgesCommit).not.toHaveBeenCalled()
	})
})

describe('isWorkflowConnectionValid 분기 노드', () => {
	it('핸들 id가 없는 노드는 같은 두 노드를 두 번 잇지 못한다', () => {
		const edges = [edge('e1', 'trigger', 'action', null)]

		expect(isWorkflowConnectionValid({ source: 'trigger', target: 'action' }, nodes, edges)).toBe(false)
		expect(isWorkflowConnectionValid({ source: 'trigger', target: 'action', sourceHandle: null }, nodes, edges)).toBe(false)
	})
})

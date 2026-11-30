import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useBranchCanvasEdges } from '@/hooks/workflow/useBranchCanvasEdges'
import type { WorkflowEdgeType, WorkflowNodeType } from '@/types/workflow'
import { createWorkflowCanvasEdge } from '@/utils/workflow/mapWorkflowCanvas'

const branchNode = {
	id: 'branch',
	position: { x: 0, y: 0 },
	data: {
		branchHandles: [
			{ id: 'b_aaaa0001', label: '긴급' },
			{ id: 'else', label: '그 외' },
		],
	},
} as unknown as WorkflowNodeType
const plainNode = { id: 'slack', position: { x: 300, y: 0 }, data: {} } as unknown as WorkflowNodeType

const edges: WorkflowEdgeType[] = [
	createWorkflowCanvasEdge({ source: 'branch', target: 'slack', conditionType: 'b_aaaa0001' }, 'e1'),
	createWorkflowCanvasEdge({ source: 'slack', target: 'branch', conditionType: null }, 'e2'),
]

describe('useBranchCanvasEdges', () => {
	it('분기 노드 엣지에 갈래 핸들과 라벨을 입히고 다른 노드 엣지는 라벨을 비운다', () => {
		const { result } = renderHook(() => useBranchCanvasEdges({ nodes: [branchNode, plainNode], edges }))

		expect(result.current.edges.map(edge => [edge.id, edge.sourceHandle, edge.data?.label])).toEqual([
			['e1', 'b_aaaa0001', '긴급'],
			['e2', undefined, undefined],
		])
	})

	// 페이지의 displayEdges 메모와 ReactFlow edges prop이 이 참조에 기대어, 매번 새 배열이면 노드를 끌 때마다 모든 엣지를 다시 그린다.
	it('노드·엣지 목록이 같으면 다시 렌더해도 같은 엣지 배열을 돌려준다', () => {
		const nodes = [branchNode, plainNode]
		const { result, rerender } = renderHook(props => useBranchCanvasEdges(props), { initialProps: { nodes, edges } })
		const first = result.current.edges

		rerender({ nodes, edges })

		expect(result.current.edges).toBe(first)
	})
})

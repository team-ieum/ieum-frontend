import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { branchIfEntryFixture, nodeCatalogEntriesFixture } from '@/mocks/fixtures/nodeCatalog'
import WorkFlowPage from '@/pages/WorkFlowPage'
import type { WorkflowEdgeDto, WorkflowNodeDto } from '@/types/workflowList'
import { createTestQueryClient } from '@/test/createTestQueryClient'
import { getWorkflowDraftKey } from '@/utils/workflow/workflowDraftStorage'

// 편집 화면이 분기 노드 엣지를 갈래 핸들·라벨로 그리고, 설정 패널에서 갈래를 바꾸면 캔버스와 초안의 연결을 함께 고치는지 확인한다.
// 실제 ReactFlow는 jsdom에서 핸들 위치를 잴 수 없어, 받은 엣지의 핸들·라벨을 글자로 그리는 mock을 쓴다.

const mocks = vi.hoisted(() => ({
	workflow: undefined as { nodes: WorkflowNodeDto[]; edges: WorkflowEdgeDto[] } | undefined,
}))

vi.mock('@xyflow/react', async () => {
	const actual = await vi.importActual<typeof import('@xyflow/react')>('@xyflow/react')
	const { useContext } = await import('react')
	const { WorkflowNodeActionsContext } = await import('@/components/workflow/WorkflowNodeActionsContext')
	type MockEdge = { id: string; sourceHandle?: string | null; data?: { label?: string; isUnmatchedBranch?: boolean } }
	type MockNode = { id: string }
	// 실제 노드 카드의 + 버튼처럼 캔버스가 준 편집 동작으로 다음 노드 고르기를 연다.
	const NextNodeButton = ({ nodeId }: { nodeId: string }) => {
		const actions = useContext(WorkflowNodeActionsContext)
		return actions ? (
			<button type='button' onClick={event => actions.onAddNext(nodeId, event.currentTarget)}>
				{`다음 노드 추가 ${nodeId}`}
			</button>
		) : null
	}
	return {
		...actual,
		ReactFlow: ({
			nodes,
			edges,
			onNodeClick,
			onInit,
			ref,
		}: {
			nodes: MockNode[]
			edges: MockEdge[]
			onNodeClick?: (event: never, node: MockNode) => void
			onInit?: (instance: unknown) => void
			ref?: (element: HTMLDivElement | null) => void
		}) => (
			<div
				ref={element => {
					ref?.(element)
					// 다음 노드 배치는 화면 좌표 변환과 화면 이동만 쓴다.
					if (element)
						onInit?.({
							screenToFlowPosition: (position: { x: number; y: number }) => position,
							setCenter: async () => true,
							getZoom: () => 1,
							deleteElements: async () => undefined,
						})
				}}
			>
				{nodes.map(node => (
					<div key={node.id}>
						<button type='button' onClick={() => onNodeClick?.({} as never, node)}>
							{`노드 선택 ${node.id}`}
						</button>
						<NextNodeButton nodeId={node.id} />
					</div>
				))}
				<ul aria-label='캔버스 연결'>
					{edges.map(edge => (
						<li key={edge.id}>
							{`${edge.id} | ${edge.sourceHandle ?? '핸들 없음'} | ${edge.data?.label ?? '라벨 없음'}${edge.data?.isUnmatchedBranch ? ' | 실행 안 됨' : ''}`}
						</li>
					))}
				</ul>
			</div>
		),
		Background: () => null,
		Controls: () => null,
		MiniMap: () => null,
	}
})

vi.mock('@/hooks/workflow/queries/useWorkflowQuery', () => ({
	useWorkflowQuery: () => ({
		data: { data: { id: 'workflow-1', name: '긴급 메일', active: false, version: 1, ...mocks.workflow } },
	}),
}))

vi.mock('@/hooks/workflow/queries/useNodeCatalogQuery', () => ({
	useNodeCatalogQuery: () => ({
		data: { data: { entries: [...nodeCatalogEntriesFixture, branchIfEntryFixture] } },
		isPending: false,
		isError: false,
	}),
}))

vi.mock('@/hooks/aiCredentials/queries/useProvidersQuery', () => ({
	useProvidersQuery: () => ({ data: undefined, isError: true }),
}))

vi.mock('@/hooks/workflow/useWorkflowExecution', () => ({
	useWorkflowExecution: () => ({
		execute: vi.fn(),
		phase: 'idle',
		isExecuting: false,
		canExecute: true,
		nodeStatus: {},
		errorMessage: null,
		executionId: null,
		requestId: null,
	}),
}))

vi.mock('@/components/workflow/WorkflowChat', () => ({ default: () => null }))

const triggerNode: WorkflowNodeDto = { id: 'trigger', type: 'TRIGGER', event: 'manual.run', label: '직접 실행', config: {} }
const slackNode: WorkflowNodeDto = {
	id: 'slack',
	type: 'ACTION',
	event: 'slack_bot.send_channel_message',
	label: '채널에 알리기',
	config: { brand: 'slack' },
}
const otherNode: WorkflowNodeDto = { ...slackNode, id: 'other', label: '다른 알림' }
const rule = { left: '{{nodes.trigger.output.subject}}', operator: 'contains', right: '긴급' }
const branchNode = (config: Record<string, unknown>): WorkflowNodeDto => ({
	id: 'branch',
	type: 'CONDITION',
	event: 'branch.if',
	label: '긴급 메일 나누기',
	config,
})

const renderPage = (nodes: WorkflowNodeDto[], edges: WorkflowEdgeDto[]) => {
	mocks.workflow = { nodes, edges }
	render(
		<QueryClientProvider client={createTestQueryClient()}>
			<MemoryRouter initialEntries={['/workflow/workflow-1']}>
				<Routes>
					<Route path='/workflow/:workflowId' element={<WorkFlowPage />} />
				</Routes>
			</MemoryRouter>
		</QueryClientProvider>
	)
}

const getCanvasEdges = () =>
	within(screen.getByRole('list', { name: '캔버스 연결' }))
		.queryAllByRole('listitem')
		.map(item => item.textContent)
const readDraft = () =>
	JSON.parse(localStorage.getItem(getWorkflowDraftKey('workflow-1')) ?? '{}') as {
		nodes?: WorkflowNodeDto[]
		edges?: WorkflowEdgeDto[]
	}
const readDraftEdges = () =>
	(JSON.parse(localStorage.getItem(getWorkflowDraftKey('workflow-1')) ?? '{}') as { edges?: WorkflowEdgeDto[] }).edges

describe('편집 화면 분기 노드', () => {
	it('분기 노드 엣지는 conditionType 핸들과 갈래 이름 라벨로 그리고, 맞는 갈래가 없으면 실행되지 않는 엣지로 알린다', () => {
		renderPage(
			[
				triggerNode,
				branchNode({ branches: [{ key: 'b_aaaa0001', name: '긴급', match: 'all', rules: [rule] }] }),
				slackNode,
				otherNode,
			],
			[
				{ id: 'e-trigger', source: 'trigger', target: 'branch', conditionType: null },
				{ id: 'e-urgent', source: 'branch', target: 'slack', conditionType: 'b_aaaa0001' },
				{ id: 'e-null', source: 'branch', target: 'other', conditionType: null },
			]
		)

		expect(getCanvasEdges()).toEqual([
			'e-trigger | 핸들 없음 | 라벨 없음',
			'e-urgent | b_aaaa0001 | 긴급',
			'e-null | 핸들 없음 | 갈래 없음 · 실행 안 됨 | 실행 안 됨',
		])
	})

	it('설정 패널에서 갈래를 지우면 그 갈래의 연결을 캔버스와 초안에서 함께 지우고 원래 맞지 않던 연결은 남긴다', async () => {
		const user = userEvent.setup()
		renderPage(
			[
				triggerNode,
				branchNode({
					branches: [
						{ key: 'b_aaaa0001', name: '긴급', match: 'all', rules: [rule] },
						{ key: 'b_aaaa0002', name: '고액', match: 'all', rules: [rule] },
					],
				}),
				slackNode,
				otherNode,
			],
			[
				{ id: 'e-urgent', source: 'branch', target: 'slack', conditionType: 'b_aaaa0001' },
				{ id: 'e-large', source: 'branch', target: 'other', conditionType: 'b_aaaa0002' },
				{ id: 'e-null', source: 'branch', target: 'other', conditionType: null },
			]
		)

		await user.click(screen.getByRole('button', { name: '노드 선택 branch' }))
		await user.click(await screen.findByRole('button', { name: '고액 갈래 지우기' }))

		expect(getCanvasEdges()).toEqual([
			'e-urgent | b_aaaa0001 | 긴급',
			'e-null | 핸들 없음 | 갈래 없음 · 실행 안 됨 | 실행 안 됨',
		])
		expect(readDraftEdges()).toEqual([
			{ id: 'e-urgent', source: 'branch', target: 'slack', conditionType: 'b_aaaa0001' },
			{ id: 'e-null', source: 'branch', target: 'other', conditionType: null },
		])
	})

	it('여기서 멈추기로 바꾸면 그 외 연결을 지운다', async () => {
		const user = userEvent.setup()
		renderPage(
			[
				triggerNode,
				branchNode({ branches: [{ key: 'b_aaaa0001', name: '긴급', match: 'all', rules: [rule] }] }),
				slackNode,
				otherNode,
			],
			[
				{ id: 'e-urgent', source: 'branch', target: 'slack', conditionType: 'b_aaaa0001' },
				{ id: 'e-else', source: 'branch', target: 'other', conditionType: 'else' },
			]
		)

		await user.click(screen.getByRole('button', { name: '노드 선택 branch' }))
		await user.click(await screen.findByLabelText(/^아무 갈래도 안 맞으면/, { selector: 'button' }))
		const listbox = await screen.findByRole('listbox', { name: '아무 갈래도 안 맞으면 목록' })
		await user.click(within(listbox).getByRole('option', { name: '여기서 멈추기' }))

		expect(getCanvasEdges()).toEqual(['e-urgent | b_aaaa0001 | 긴급'])
		expect(readDraftEdges()?.map(edge => edge.id)).toEqual(['e-urgent'])
	})

	it('레거시 노드를 갈래 방식으로 바꾸면 참 연결은 첫 갈래로, 거짓 연결은 그 외로 옮긴다', async () => {
		const user = userEvent.setup()
		renderPage(
			[
				triggerNode,
				branchNode({ operator: 'contains', left: '{{nodes.trigger.output.subject}}', right: '긴급' }),
				slackNode,
				otherNode,
			],
			[
				{ id: 'e-true', source: 'branch', target: 'slack', conditionType: 'true' },
				{ id: 'e-false', source: 'branch', target: 'other', conditionType: 'false' },
			]
		)
		expect(getCanvasEdges()).toEqual(['e-true | true | 참', 'e-false | false | 그 외'])

		await user.click(screen.getByRole('button', { name: '노드 선택 branch' }))
		await user.click(await screen.findByRole('button', { name: '갈래 방식으로 바꾸기' }))

		const [first, second] = getCanvasEdges()
		expect(first).toMatch(/^e-true \| b_[0-9a-f]{8} \| 맞을 때$/)
		expect(second).toBe('e-false | else | 그 외')
		const draftEdges = readDraftEdges()
		expect(draftEdges?.[0].conditionType).toMatch(/^b_[0-9a-f]{8}$/)
		expect(draftEdges?.[1].conditionType).toBe('else')
	})

	describe('분기 노드 뒤 다음 노드 추가', () => {
		const addSlackAfterBranch = async (user: ReturnType<typeof userEvent.setup>) => {
			await user.click(screen.getByRole('button', { name: '다음 노드 추가 branch' }))
			const palette = screen.getByRole('complementary', { name: '다음 노드 추가' })
			await user.click(within(palette).getByRole('button', { name: /^Slack\s*\d+개$/ }))
			await user.click(within(palette).getByRole('button', { name: /^Slack 채널에 메시지 보내기/ }))
		}

		it('아직 연결이 없는 첫 갈래 핸들로 새 노드를 잇는다', async () => {
			const user = userEvent.setup()
			renderPage(
				[
					triggerNode,
					branchNode({
						branches: [
							{ key: 'b_aaaa0001', name: '긴급', match: 'all', rules: [rule] },
							{ key: 'b_aaaa0002', name: '고액', match: 'all', rules: [rule] },
						],
					}),
					slackNode,
				],
				[{ id: 'e-urgent', source: 'branch', target: 'slack', conditionType: 'b_aaaa0001' }]
			)

			await addSlackAfterBranch(user)

			const { nodes, edges } = readDraft()
			const added = nodes?.at(-1)
			expect(added?.event).toBe('slack_bot.send_channel_message')
			expect(edges?.at(-1)).toMatchObject({ source: 'branch', target: added?.id, conditionType: 'b_aaaa0002' })
			expect(getCanvasEdges().at(-1)).toMatch(/\| b_aaaa0002 \| 고액$/)
		})

		it('갈래도 그 외도 없어 이을 핸들이 없으면 노드만 붙이고 연결하지 않는다', async () => {
			const user = userEvent.setup()
			renderPage([triggerNode, branchNode({ branches: [], otherwise: 'stop' })], [])

			await addSlackAfterBranch(user)

			const { nodes, edges } = readDraft()
			expect(nodes?.at(-1)?.event).toBe('slack_bot.send_channel_message')
			expect(edges).toEqual([])
			expect(getCanvasEdges()).toEqual([])
		})
	})
})

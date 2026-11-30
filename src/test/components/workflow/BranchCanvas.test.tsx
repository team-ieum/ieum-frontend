import type { EdgeProps, NodeProps } from '@xyflow/react'
import { render, screen, within } from '@testing-library/react'
import { StrictMode, type ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import AnimatedEdge from '@/components/workflow/AnimatedEdge'
import WorkflowNode from '@/components/workflow/WorkflowNode'
import type { WorkflowEdgeType, WorkflowNodeType } from '@/types/workflow'

// 분기 노드 카드의 갈래별 출력 핸들과 분기 엣지 라벨·경고 표시를 확인한다.

const mocks = vi.hoisted(() => ({ updateNodeInternals: vi.fn() }))

vi.mock('@xyflow/react', async () => {
	const actual = await vi.importActual<typeof import('@xyflow/react')>('@xyflow/react')
	return {
		...actual,
		Handle: ({
			type,
			id,
			isConnectable,
			'aria-label': label,
		}: {
			type: string
			id?: string
			isConnectable?: boolean
			'aria-label'?: string
		}) => (
			<span
				data-testid={`handle-${type}`}
				data-handle-id={id}
				data-connectable={isConnectable === undefined ? undefined : String(isConnectable)}
				aria-label={label}
			/>
		),
		getBezierPath: () => ['M 0 0 C 20 0 20 40 40 40', 20, 20],
		EdgeLabelRenderer: ({ children }: { children: ReactNode }) => <div>{children}</div>,
		EdgeToolbar: () => null,
		useReactFlow: () => ({ deleteElements: vi.fn() }),
		useUpdateNodeInternals: () => mocks.updateNodeInternals,
	}
})

const createNodeProps = (branchHandles?: { id: string; label: string }[]) =>
	({
		id: 'branch-1',
		data: {
			nodeType: 'CONDITION',
			role: 'action',
			typeLabel: '조건',
			step: 2,
			title: '긴급 메일 나누기',
			technicalDetails: [],
			isOutsideCatalog: false,
			missingRequiredCount: 0,
			status: 'idle',
			technicalMode: false,
			branchHandles,
		},
		selected: false,
	}) as unknown as NodeProps<WorkflowNodeType>

const createEdgeProps = (data: NonNullable<WorkflowEdgeType['data']>) =>
	({
		id: 'edge-1',
		source: 'branch-1',
		target: 'slack-1',
		sourceX: 0,
		sourceY: 0,
		targetX: 40,
		targetY: 40,
		sourcePosition: 'right',
		targetPosition: 'left',
		selected: false,
		markerEnd: 'marker',
		data,
	}) as unknown as EdgeProps<WorkflowEdgeType>

describe('분기 노드 캔버스 표시', () => {
	it('분기 노드는 갈래 줄마다 핸들 id가 갈래 key인 출력 핸들을 두고 기본 출력 핸들은 두지 않는다', () => {
		render(
			<WorkflowNode
				{...createNodeProps([
					{ id: 'b_aaaa0001', label: '긴급' },
					{ id: 'else', label: '그 외' },
				])}
			/>
		)

		const list = screen.getByRole('list', { name: '갈래' })
		expect(
			within(list)
				.getAllByRole('listitem')
				.map(item => item.textContent)
		).toEqual(['긴급', '그 외'])
		const sources = screen.getAllByTestId('handle-source')
		expect(sources.map(handle => handle.dataset.handleId)).toEqual(['b_aaaa0001', 'else'])
		expect(sources[0]).toHaveAccessibleName('긴급 갈래 출력')
	})

	// 노드 크기가 그대로면 ReactFlow가 핸들 위치를 다시 재지 않아, 핸들이 바뀔 때 직접 다시 재게 해야 한다.
	it('처음 그릴 때는 핸들 위치를 다시 재지 않고, 갈래 핸들 id나 순서가 바뀔 때만 다시 재게 한다', () => {
		mocks.updateNodeInternals.mockClear()
		// 개발 모드처럼 effect를 두 번 실행해도 처음 그릴 때는 부르지 않아야 한다.
		const { rerender } = render(
			<WorkflowNode
				{...createNodeProps([
					{ id: 'true', label: '참' },
					{ id: 'false', label: '그 외' },
				])}
			/>,
			{ wrapper: StrictMode }
		)
		// 처음 그릴 때 부르면 개발 모드 StrictMode에서 fitView가 이 노드에만 맞춰진다.
		expect(mocks.updateNodeInternals).not.toHaveBeenCalled()

		rerender(
			<WorkflowNode
				{...createNodeProps([
					{ id: 'b_aaaa0001', label: '맞을 때' },
					{ id: 'else', label: '그 외' },
				])}
			/>
		)
		expect(mocks.updateNodeInternals).toHaveBeenCalledExactlyOnceWith('branch-1')

		rerender(
			<WorkflowNode
				{...createNodeProps([
					{ id: 'b_aaaa0001', label: '이름만 바꿈' },
					{ id: 'else', label: '그 외' },
				])}
			/>
		)
		expect(mocks.updateNodeInternals).toHaveBeenCalledTimes(1)

		rerender(
			<WorkflowNode
				{...createNodeProps([
					{ id: 'else', label: '그 외' },
					{ id: 'b_aaaa0001', label: '이름만 바꿈' },
				])}
			/>
		)
		expect(mocks.updateNodeInternals).toHaveBeenCalledTimes(2)
	})

	// 갈래 0개에 '여기서 멈추기'면 출력 핸들이 없어, 남은 '갈래 없음' 연결을 ReactFlow가 그리지 못한다.
	it('갈래도 그 외도 없어 출력 핸들이 없으면 새 연결을 받지 않는 경고 전용 앵커 하나를 둔다', () => {
		render(<WorkflowNode {...createNodeProps([])} />)

		const sources = screen.getAllByTestId('handle-source')
		expect(sources).toHaveLength(1)
		expect(sources[0].dataset.handleId).toBeUndefined()
		expect(sources[0].dataset.connectable).toBe('false')
	})

	it('분기 노드가 아니면 id 없는 출력 핸들 하나만 둔다', () => {
		render(<WorkflowNode {...createNodeProps()} />)

		expect(screen.queryByRole('list', { name: '갈래' })).not.toBeInTheDocument()
		const sources = screen.getAllByTestId('handle-source')
		expect(sources).toHaveLength(1)
		expect(sources[0].dataset.handleId).toBeUndefined()
	})

	it('분기 엣지는 갈래 이름 라벨을 붙이고, 실행되지 않는 엣지는 경고색 점선과 경고 라벨로 그린다', () => {
		const { container, rerender } = render(
			<svg>
				<AnimatedEdge {...createEdgeProps({ label: '긴급' })} />
			</svg>
		)

		expect(screen.getByText('긴급')).toBeInTheDocument()
		expect(container.querySelector('.react-flow__edge-path')).not.toHaveStyle({ strokeDasharray: '5 5' })

		rerender(
			<svg>
				<AnimatedEdge {...createEdgeProps({ label: '갈래 없음 · 실행 안 됨', isUnmatchedBranch: true })} />
			</svg>
		)

		expect(screen.getByText('갈래 없음 · 실행 안 됨')).toHaveClass('text-danger-700')
		// framer-motion의 pathLength 애니메이션 경로는 stroke-dasharray를 덮어쓰므로, 점선은 애니메이션 없는 경로 하나로만 그린다.
		// 다른 경로가 겹치면 실선이 점선 간격을 메운다.
		const paths = container.querySelectorAll('path')
		expect(paths).toHaveLength(1)
		expect(paths[0]).toHaveClass('react-flow__edge-path')
		expect(paths[0]).toHaveStyle({ strokeDasharray: '5 5' })
		expect(paths[0]).not.toHaveAttribute('pathLength')
	})
})

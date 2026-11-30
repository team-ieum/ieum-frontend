import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { useState, type ReactElement, type ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import Modal from '@/components/common/Modal'
import NodeSettingsPanel from '@/components/workflow/settings/NodeSettingsPanel'
import { branchIfEntryFixture } from '@/mocks/fixtures/nodeCatalog'
import { NODE_TEST_PATH } from '@/mocks/nodeTestHandlers'
import { server } from '@/mocks/server'
import type { WorkflowNodeDto } from '@/types/workflowList'
import { createTestQueryClient } from '@/test/createTestQueryClient'

// 분기 노드 설정 패널(갈래 편집기·레거시 변환)과 노드 테스트 판단 근거 표시를 확인한다.

vi.mock('@/hooks/workflow/queries/useNodeCatalogQuery', () => ({
	useNodeCatalogQuery: () => ({
		data: { data: { entries: [branchIfEntryFixture] } },
		isPending: false,
		isError: false,
		isFetching: false,
		refetch: vi.fn(),
	}),
}))

const BRANCH_KEY_PATTERN = /^b_[0-9a-f]{8}$/

const createBranchNode = (config: Record<string, unknown>): WorkflowNodeDto => ({
	id: 'branch-1',
	type: 'CONDITION',
	event: 'branch.if',
	label: '긴급 메일 나누기',
	config,
})

const urgentBranch = {
	key: 'b_aaaa0001',
	name: '긴급',
	match: 'all',
	rules: [{ left: '{{nodes.t.output.subject}}', operator: 'contains', right: '긴급' }],
}

const Harness = ({
	initialNode,
	onNodeChange,
}: {
	initialNode: WorkflowNodeDto
	onNodeChange: (node: WorkflowNodeDto) => void
}) => {
	const [node, setNode] = useState(initialNode)
	return (
		<NodeSettingsPanel
			workflowId='workflow-1'
			nodes={[node]}
			edges={[]}
			onNodeOpen={() => undefined}
			node={node}
			onNodeChange={next => {
				setNode(next)
				onNodeChange(next)
			}}
			onClose={() => undefined}
		/>
	)
}

const renderWithProviders = (ui: ReactElement) => {
	const queryClient = createTestQueryClient()
	const Wrapper = ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={queryClient}>
			<MemoryRouter>
				{children}
				<Modal />
			</MemoryRouter>
		</QueryClientProvider>
	)
	return render(ui, { wrapper: Wrapper })
}

const renderPanel = (initialNode: WorkflowNodeDto) => {
	const onNodeChange = vi.fn()
	renderWithProviders(<Harness initialNode={initialNode} onNodeChange={onNodeChange} />)
	const lastNode = () => onNodeChange.mock.calls.at(-1)?.[0] as WorkflowNodeDto
	return { onNodeChange, lastNode }
}

const getBranchSection = () => screen.getByRole('region', { name: '갈래' })
const getFieldInput = (container: HTMLElement, title: string) =>
	within(container).getByLabelText(new RegExp(`^${title}`), { selector: 'input, textarea, select, button' })

describe('분기 노드 설정 패널', () => {
	it('갈래가 있으면 갈래 편집기와 갈래 전용 칸을 보여 주고 레거시 비교 칸은 숨긴다', () => {
		renderPanel(createBranchNode({ branches: [urgentBranch] }))

		const section = getBranchSection()
		const card = within(section).getByRole('listitem', { name: '1. 긴급' })
		expect(getFieldInput(card, '갈래 이름')).toHaveValue('긴급')
		expect(getFieldInput(card, '비교할 값')).toHaveValue('{{nodes.t.output.subject}}')
		expect(getFieldInput(card, '기준값')).toHaveValue('긴급')
		// 비교할 값·비교 방식·기준값은 갈래 조건 안에만 있다.
		expect(screen.getAllByLabelText(/^비교할 값/, { selector: 'input, textarea' })).toHaveLength(1)
		expect(screen.getByLabelText(/^여러 갈래가 맞으면/, { selector: 'button' })).toBeInTheDocument()
		expect(screen.getByLabelText(/^아무 갈래도 안 맞으면/, { selector: 'button' })).toBeInTheDocument()
		expect(screen.queryByRole('button', { name: '갈래 방식으로 바꾸기' })).not.toBeInTheDocument()
	})

	it('갈래를 추가하면 새 key와 빈 조건 하나를 가진 갈래를 뒤에 붙이고 비어 있는 필수 칸을 알린다', async () => {
		const user = userEvent.setup()
		const { lastNode } = renderPanel(createBranchNode({ branches: [urgentBranch] }))

		await user.click(screen.getByRole('button', { name: '갈래 추가' }))

		const branches = lastNode().config.branches as Array<{ key: string; name: string; rules: unknown[] }>
		expect(branches).toHaveLength(2)
		expect(branches[0]).toEqual(urgentBranch)
		expect(branches[1]).toEqual({
			key: expect.stringMatching(BRANCH_KEY_PATTERN),
			name: '갈래 2',
			match: 'all',
			rules: [{ left: '', operator: 'equals', right: '' }],
		})
		expect(within(getBranchSection()).getByRole('listitem', { name: '2. 갈래 2' })).toBeInTheDocument()
		expect(screen.getByText(/필수 칸 1개가 비어 있어요/)).toBeInTheDocument()
	})

	it('조건 칸을 고치면 그 갈래 조건의 값만 바꾼다', async () => {
		const user = userEvent.setup()
		const { lastNode } = renderPanel(createBranchNode({ branches: [urgentBranch], pick: 'all' }))

		const right = getFieldInput(getBranchSection(), '기준값')
		await user.clear(right)
		await user.type(right, '장애')

		expect(lastNode().config).toEqual({
			branches: [{ ...urgentBranch, rules: [{ ...urgentBranch.rules[0], right: '장애' }] }],
			pick: 'all',
		})
	})

	it('기준값을 읽지 않는 비교 방식으로 바꾸면 기준값 칸을 숨기고 저장값에서도 지운다', async () => {
		const user = userEvent.setup()
		const { lastNode } = renderPanel(createBranchNode({ branches: [urgentBranch] }))
		const section = getBranchSection()

		await user.click(getFieldInput(section, '비교 방식'))
		const listbox = await screen.findByRole('listbox', { name: '비교 방식 목록' })
		await user.click(within(listbox).getByRole('option', { name: '비어 있음' }))

		expect((lastNode().config.branches as (typeof urgentBranch)[])[0].rules).toEqual([
			{ left: '{{nodes.t.output.subject}}', operator: 'isEmpty' },
		])
		expect(within(section).queryByLabelText(/^기준값/)).not.toBeInTheDocument()
	})

	it('갈래를 아래로 옮기거나 지우면 순서와 목록을 그대로 저장값에 반영한다', async () => {
		const user = userEvent.setup()
		const second = { ...urgentBranch, key: 'b_aaaa0002', name: '고액' }
		const { lastNode } = renderPanel(createBranchNode({ branches: [urgentBranch, second] }))

		expect(screen.getByRole('button', { name: '긴급 갈래 위로' })).toBeDisabled()
		await user.click(screen.getByRole('button', { name: '긴급 갈래 아래로' }))
		expect((lastNode().config.branches as Array<{ key: string }>).map(item => item.key)).toEqual(['b_aaaa0002', 'b_aaaa0001'])

		await user.click(screen.getByRole('button', { name: '고액 갈래 지우기' }))
		expect((lastNode().config.branches as Array<{ key: string }>).map(item => item.key)).toEqual(['b_aaaa0001'])
	})

	it('갈래가 10개면 갈래 추가를 누르기만 막고 상한을 알린다', async () => {
		const user = userEvent.setup()
		const branches = Array.from({ length: 10 }, (_, index) => ({
			...urgentBranch,
			key: `b_0000000${index}`,
			name: `갈래${index}`,
		}))
		const { onNodeChange } = renderPanel(createBranchNode({ branches }))

		const add = screen.getByRole('button', { name: '갈래 추가' })
		expect(add).toHaveAttribute('aria-disabled', 'true')
		expect(add).toHaveAccessibleDescription('갈래는 10개까지 만들 수 있어요.')
		await user.click(add)

		expect(onNodeChange).not.toHaveBeenCalled()
	})

	it('레거시 노드는 옛 비교 칸과 바꾸기 버튼을 보여 주고, 누르면 옛 조건을 첫 갈래로 옮긴다', async () => {
		const user = userEvent.setup()
		const { lastNode } = renderPanel(
			createBranchNode({ operator: 'contains', left: '{{nodes.t.output.subject}}', right: '긴급', caseSensitive: true })
		)

		expect(screen.getByLabelText(/^비교할 값/, { selector: 'input, textarea' })).toHaveValue('{{nodes.t.output.subject}}')
		expect(screen.queryByLabelText(/^아무 갈래도 안 맞으면/)).not.toBeInTheDocument()

		await user.click(screen.getByRole('button', { name: '갈래 방식으로 바꾸기' }))

		expect(lastNode().config).toEqual({
			caseSensitive: true,
			branches: [
				{
					key: expect.stringMatching(BRANCH_KEY_PATTERN),
					name: '맞을 때',
					match: 'all',
					rules: [{ left: '{{nodes.t.output.subject}}', operator: 'contains', right: '긴급' }],
				},
			],
		})
		expect(within(getBranchSection()).getByRole('listitem', { name: '1. 맞을 때' })).toBeInTheDocument()
	})
})

describe('분기 노드 테스트 판단 근거', () => {
	it('테스트하면 확인 없이 실행하고 고른 갈래·조건 통과 여부·경고를 보여 주며 출력에서 _branchKeys를 뺀다', async () => {
		const user = userEvent.setup()
		server.use(
			http.post(NODE_TEST_PATH, () =>
				HttpResponse.json({
					success: true,
					message: 'OK',
					code: 'OK',
					data: {
						status: 'SUCCESS',
						output: { branch: '긴급', branches: ['긴급'], matched: true, result: true, _branchKeys: ['b_aaaa0001'] },
						testedAt: '2026-11-06T02:06:48Z',
						detail: {
							picked: ['b_aaaa0001'],
							branches: [
								{
									key: 'b_aaaa0001',
									name: '긴급',
									matched: true,
									rules: [{ left: '[긴급] 서버', operator: 'contains', right: '긴급', passed: true }],
								},
								{
									key: 'b_aaaa0002',
									name: '고액',
									matched: false,
									rules: [{ left: '약 1천', operator: 'greaterThan', right: '100000', passed: false }],
								},
							],
							warnings: ["갈래 '고액' 1번째 조건: '약 1천'을(를) 숫자로 읽지 못해 거짓으로 봤어요."],
						},
					},
				})
			)
		)
		renderPanel(createBranchNode({ branches: [urgentBranch] }))

		await user.click(screen.getByRole('button', { name: '테스트' }))

		const detail = await screen.findByRole('region', { name: '판단 근거' })
		expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
		expect(within(detail).getByText('고른 갈래: 긴급')).toBeInTheDocument()
		expect(within(detail).getByRole('list', { name: '판단 경고' })).toHaveTextContent('숫자로 읽지 못해 거짓으로 봤어요')
		const urgent = within(detail).getByRole('listitem', { name: '긴급 갈래' })
		expect(urgent).toHaveTextContent('맞음')
		expect(urgent).toHaveTextContent('고름')
		expect(within(urgent).getByLabelText('통과')).toBeInTheDocument()
		const large = within(detail).getByRole('listitem', { name: '고액 갈래' })
		expect(large).toHaveTextContent('안 맞음')
		expect(large).toHaveTextContent('약 1천 보다 큼 100000')
		expect(within(large).getByLabelText('통과 못 함')).toBeInTheDocument()
		await waitFor(() => expect(screen.getByLabelText('테스트 출력')).toHaveTextContent('"matched": true'))
		expect(screen.getByLabelText('테스트 출력')).not.toHaveTextContent('_branchKeys')
	})
})

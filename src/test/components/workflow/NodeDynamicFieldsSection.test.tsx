import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { useState, type ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import NodeSettingsPanel from '@/components/workflow/settings/NodeSettingsPanel'
import { googleSheetsAppendEntryFixture } from '@/mocks/fixtures/nodeCatalog'
import { NODE_FIELDS_PATH, nodeFieldsOk, SHEET_COLUMNS_BY_SHEET_ID } from '@/mocks/nodeFieldsHandlers'
import { server } from '@/mocks/server'
import type { WorkflowNodeDto } from '@/types/workflowList'
import type { WorkflowValidationErrorDto } from '@/types/workflowValidation'
import { createTestQueryClient } from '@/test/createTestQueryClient'

// 동적 칸(fieldsSource)을 Sheets '시트에 행 추가' 노드 설정 패널로 확인한다.

vi.mock('@/hooks/workflow/queries/useNodeCatalogQuery', () => ({
	useNodeCatalogQuery: () => ({
		data: { data: { entries: [googleSheetsAppendEntryFixture] } },
		isPending: false,
		isError: false,
		isFetching: false,
		refetch: vi.fn(),
	}),
}))

const SECTION_NAME = /^열/

const createSheetsNode = (config: Record<string, unknown>): WorkflowNodeDto => ({
	id: 'sheets-1',
	type: 'ACTION',
	event: 'google_sheets.append',
	label: '시트에 행 추가',
	config: { brand: 'google', ...config },
})

const readyConfig = { spreadsheet_id: 'sheet-abc', sheet_id: '0', _names: { spreadsheet_id: '고객 명단', sheet_id: 'Sheet1' } }

const Harness = ({
	initialNode,
	validationErrors,
	onNodeChange,
}: {
	initialNode: WorkflowNodeDto
	validationErrors?: WorkflowValidationErrorDto[]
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
			validationErrors={validationErrors}
			onNodeChange={next => {
				setNode(next)
				onNodeChange(next)
			}}
			onClose={() => undefined}
		/>
	)
}

const renderPanel = (initialNode: WorkflowNodeDto, validationErrors?: WorkflowValidationErrorDto[]) => {
	const onNodeChange = vi.fn()
	const queryClient = createTestQueryClient()
	const Wrapper = ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={queryClient}>
			<MemoryRouter>{children}</MemoryRouter>
		</QueryClientProvider>
	)
	render(<Harness initialNode={initialNode} validationErrors={validationErrors} onNodeChange={onNodeChange} />, {
		wrapper: Wrapper,
	})
	const lastNode = () => onNodeChange.mock.calls.at(-1)?.[0] as WorkflowNodeDto
	return { lastNode }
}

/** fields 요청 URL을 모으고, 응답은 `respond`(없으면 기본 mock 열 목록)로 정한다. */
const observeFieldsRequests = (respond?: (url: URL) => Response | Promise<Response>) => {
	const requests: URL[] = []
	server.use(
		http.get(NODE_FIELDS_PATH, ({ request }) => {
			const url = new URL(request.url)
			requests.push(url)
			return respond ? respond(url) : nodeFieldsOk(SHEET_COLUMNS_BY_SHEET_ID[url.searchParams.get('sheet_id') ?? ''] ?? [])
		})
	)
	return requests
}

const apiError = (code: string, message: string, status: number) =>
	HttpResponse.json({ success: false, data: null, message, code }, { status })

/**
 * 다른 칸 드롭다운을 열어 options 응답 하나를 기다린다. 요청은 axios·MSW를 거쳐 비동기로 handler에 닿아,
 * 렌더 직후에 요청 수를 세면 실제로 나간 요청도 0으로 보인다. 그 뒤에 센 요청 수를 '부르지 않음'의 근거로 쓴다.
 */
const waitForOptionsRoundTrip = async (user: ReturnType<typeof userEvent.setup>, title: string, optionName: RegExp) => {
	await user.click(screen.getByRole('combobox', { name: new RegExp(`^${title}`) }))
	const listbox = await screen.findByRole('listbox', { name: `${title} 목록` })
	await within(listbox).findByRole('option', { name: optionName })
}

const getSection = () => screen.getByRole('region', { name: SECTION_NAME })
const getInnerInput = (title: string) => within(getSection()).getByLabelText(title, { selector: 'input, textarea' })

describe('동적 칸 설정(Sheets 열)', () => {
	it('워크시트가 비어 있으면 칸 목록을 부르지 않고 먼저 채울 칸을 안내한다', async () => {
		const user = userEvent.setup()
		const requests = observeFieldsRequests()
		renderPanel(createSheetsNode({ spreadsheet_id: 'sheet-abc' }))

		expect(within(getSection()).getByText("'워크시트' 칸을 먼저 채우면 칸이 나타나요.")).toBeInTheDocument()
		await waitForOptionsRoundTrip(user, '워크시트', /^매출/)
		expect(requests).toHaveLength(0)
	})

	it('스프레드시트가 참조식이면 칸 목록을 부르지 않고 이유를 안내한다', async () => {
		const user = userEvent.setup()
		const requests = observeFieldsRequests()
		renderPanel(createSheetsNode({ spreadsheet_id: '{{nodes.a.output.id}}', sheet_id: '0' }))

		expect(within(getSection()).getByText(/'스프레드시트' 칸이 참조식이라 칸을 불러올 수 없어요/)).toBeInTheDocument()
		await waitForOptionsRoundTrip(user, '스프레드시트', /^고객 명단/)
		expect(requests).toHaveLength(0)
	})

	it('부모 칸이 차면 시트·워크시트 id로 열 목록을 받아 열마다 칸을 그리고, 받는 동안 skeleton을 보여 준다', async () => {
		let release: () => void = () => undefined
		const gate = new Promise<void>(resolve => {
			release = resolve
		})
		const requests = observeFieldsRequests(async url => {
			await gate
			return nodeFieldsOk(SHEET_COLUMNS_BY_SHEET_ID[url.searchParams.get('sheet_id') ?? ''])
		})
		renderPanel(createSheetsNode(readyConfig))

		expect(within(getSection()).getByRole('status', { name: '열 칸 불러오는 중' })).toHaveAttribute('aria-busy', 'true')
		release()

		expect(await within(getSection()).findByLabelText('이름 (A)', { selector: 'input' })).toBeInTheDocument()
		expect(getInnerInput('이메일 (B)')).toBeInTheDocument()
		expect(getInnerInput('(제목 없음) (C)')).toBeInTheDocument()
		expect(requests).toHaveLength(1)
		expect(requests[0].pathname).toMatch(/\/api\/v1\/integrations\/google\/fields\/sheet_columns$/)
		expect(Object.fromEntries(requests[0].searchParams)).toEqual({ spreadsheet_id: 'sheet-abc', sheet_id: '0' })
	})

	it('열 칸에 값·참조식을 넣으면 열 문자 key로 저장하고 열 이름을 _names에 두며, 비우면 둘 다 지운다', async () => {
		const user = userEvent.setup()
		observeFieldsRequests()
		const { lastNode } = renderPanel(createSheetsNode(readyConfig))

		await user.type(await within(getSection()).findByLabelText('이름 (A)', { selector: 'input' }), '홍길동')
		// userEvent는 `{`를 특수 키로 읽어 `{{`로 한 글자를 넣는다.
		await user.type(getInnerInput('이메일 (B)'), '{{{{nodes.t.output.email}}')

		expect(lastNode().config).toEqual({
			brand: 'google',
			...readyConfig,
			columns: { A: '홍길동', B: '{{nodes.t.output.email}}' },
			_names: { ...readyConfig._names, columns: { A: '이름 (A)', B: '이메일 (B)' } },
		})

		await user.clear(getInnerInput('이름 (A)'))
		await user.clear(getInnerInput('이메일 (B)'))

		expect(lastNode().config).toEqual({ brand: 'google', ...readyConfig })
	})

	it('머리글이 참조식처럼 생겨도 표시 이름은 참조 문제로 세지 않는다', async () => {
		const user = userEvent.setup()
		observeFieldsRequests(() =>
			nodeFieldsOk([{ key: 'A', title: '{{nodes.missing.output.email}} (A)', type: 'string', required: false }])
		)
		renderPanel(createSheetsNode(readyConfig))

		await user.type(
			await within(getSection()).findByLabelText('{{nodes.missing.output.email}} (A)', { selector: 'input' }),
			'홍길동'
		)

		expect(screen.queryByText(/참조 \d+곳을 확인해 주세요/)).not.toBeInTheDocument()
	})

	it('목록에 없는 저장값은 따로 보여 주고 지울 수 있다', async () => {
		const user = userEvent.setup()
		observeFieldsRequests()
		const { lastNode } = renderPanel(
			createSheetsNode({
				...readyConfig,
				columns: { A: '홍길동', Z: '옛 값' },
				_names: { ...readyConfig._names, columns: { A: '이름 (A)', Z: '옛 열 (Z)' } },
			})
		)

		expect(await within(getSection()).findByText('목록에 없는 칸')).toBeInTheDocument()
		expect(getInnerInput('이름 (A)')).toHaveValue('홍길동')
		expect(within(getSection()).getByText('옛 열 (Z): 옛 값')).toBeInTheDocument()

		await user.click(within(getSection()).getByRole('button', { name: '옛 열 (Z) 값 지우기' }))

		expect(lastNode().config.columns).toEqual({ A: '홍길동' })
		expect((lastNode().config._names as Record<string, unknown>).columns).toEqual({ A: '이름 (A)' })
		expect(within(getSection()).queryByText('목록에 없는 칸')).not.toBeInTheDocument()
	})

	it('워크시트를 바꾸면 채운 열 값을 비우고 새 워크시트의 열을 받는다', async () => {
		const user = userEvent.setup()
		const requests = observeFieldsRequests()
		const { lastNode } = renderPanel(
			createSheetsNode({
				...readyConfig,
				columns: { A: '홍길동' },
				_names: { ...readyConfig._names, columns: { A: '이름 (A)' } },
			})
		)
		await within(getSection()).findByLabelText('이름 (A)', { selector: 'input' })

		await user.click(screen.getByRole('combobox', { name: /^워크시트/ }))
		const listbox = await screen.findByRole('listbox', { name: '워크시트 목록' })
		await user.click(await within(listbox).findByRole('option', { name: /^매출/ }))

		expect(lastNode().config).toEqual({
			brand: 'google',
			spreadsheet_id: 'sheet-abc',
			sheet_id: '1',
			_names: { spreadsheet_id: '고객 명단', sheet_id: '매출' },
		})
		expect(await within(getSection()).findByLabelText('날짜 (A)', { selector: 'input' })).toHaveValue('')
		expect(requests.map(url => url.searchParams.get('sheet_id'))).toEqual(['0', '1'])
	})

	it('Google 권한이 부족하면 통합 설정으로 안내하고 저장된 값은 그대로 보여 준다', async () => {
		observeFieldsRequests(() => apiError('GOOGLE_SCOPE_REQUIRED', '서버 메시지', 403))
		renderPanel(createSheetsNode({ ...readyConfig, columns: { A: '홍길동' } }))

		const alert = await within(getSection()).findByRole('alert')
		expect(alert).toHaveTextContent('Google 권한이 더 필요해요')
		expect(within(alert).getByRole('link', { name: '통합 설정 열기' })).toHaveAttribute('href', '/inter-setting')
		expect(within(getSection()).getByText('저장된 값')).toBeInTheDocument()
		expect(within(getSection()).getByText(/홍길동/)).toBeInTheDocument()
	})

	it('입력 오류는 서버 문구로 안내하고 다시 시도하면 열 목록을 받는다', async () => {
		const user = userEvent.setup()
		let shouldFail = true
		observeFieldsRequests(url =>
			shouldFail
				? apiError('INVALID_INPUT', '워크시트 ID 형식이 올바르지 않습니다.', 400)
				: nodeFieldsOk(SHEET_COLUMNS_BY_SHEET_ID[url.searchParams.get('sheet_id') ?? ''])
		)
		renderPanel(createSheetsNode(readyConfig))

		const alert = await within(getSection()).findByRole('alert')
		expect(alert).toHaveTextContent('워크시트 ID 형식이 올바르지 않습니다.')
		shouldFail = false
		await user.click(within(alert).getByRole('button', { name: '다시 시도' }))

		expect(await within(getSection()).findByLabelText('이름 (A)', { selector: 'input' })).toBeInTheDocument()
		expect(within(getSection()).queryByRole('alert')).not.toBeInTheDocument()
	})

	it('다시 불러오기를 누르면 바뀐 머리글로 칸을 다시 그린다', async () => {
		const user = userEvent.setup()
		let header = '이름'
		const requests = observeFieldsRequests(() =>
			nodeFieldsOk([{ key: 'A', title: `${header} (A)`, type: 'string', required: false }])
		)
		renderPanel(createSheetsNode(readyConfig))
		await within(getSection()).findByLabelText('이름 (A)', { selector: 'input' })

		header = '성명'
		await user.click(within(getSection()).getByRole('button', { name: '열 칸 다시 불러오기' }))

		expect(await within(getSection()).findByLabelText('성명 (A)', { selector: 'input' })).toBeInTheDocument()
		expect(requests).toHaveLength(2)
	})

	it('열 칸 경로의 검사 오류는 그 열 칸에, 칸 전체 오류는 칸 묶음 아래에 보여 준다', async () => {
		observeFieldsRequests()
		renderPanel(createSheetsNode({ ...readyConfig, columns: { A: '{{nodes.x.output.y}}' } }), [
			{ nodeId: 'sheets-1', field: 'config.columns.A', code: 'REF_UNKNOWN_NODE', message: '없는 노드를 참조해요.' },
			{
				nodeId: 'sheets-1',
				field: 'config.columns',
				code: 'REF_NOT_ALLOWED',
				message: '칸 전체에는 참조식을 쓸 수 없어요.',
			},
		])

		const input = await within(getSection()).findByLabelText('이름 (A)', { selector: 'input' })
		await waitFor(() => expect(input).toHaveAccessibleDescription(/없는 노드를 참조해요/))
		expect(input).not.toHaveAccessibleDescription(/칸 전체에는/)
		expect(within(getSection()).getByText('칸 전체에는 참조식을 쓸 수 없어요.')).toBeInTheDocument()
	})
})

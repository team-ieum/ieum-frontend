import { delay, http, HttpResponse, type HttpHandler } from 'msw'
import type { NodeCatalogField } from '@/types/nodeCatalog'
import type { NodeFieldsResponse } from '@/types/nodeFields'

export const NODE_FIELDS_PATH = '*/api/v1/integrations/:app/fields/:resource'

type NodeFieldsHandlersOptions = {
	delayMs?: number
}

const column = (letter: string, header: string | null): NodeCatalogField => ({
	key: letter,
	title: header === null ? letter : `${header} (${letter})`,
	type: 'string',
	required: false,
})

// 워크시트(sheetId)별 1행 머리글. 실제 응답처럼 빈 머리글은 '(제목 없음)'이고 key는 열 문자다.
export const SHEET_COLUMNS_BY_SHEET_ID: Record<string, NodeCatalogField[]> = {
	'0': [column('A', '이름'), column('B', '이메일'), column('C', '(제목 없음)')],
	'1': [column('A', '날짜'), column('B', '금액')],
}

export const nodeFieldsOk = (fields: NodeCatalogField[]) =>
	HttpResponse.json<NodeFieldsResponse>({ success: true, data: { fields }, message: 'OK', code: 'OK' })

/**
 * 동적 칸 목록(fields API) mock. Sheets 열(`google.sheet_columns`)만 칸을 주고 나머지 공급원은 빈 목록이다.
 * 단위 테스트는 공급원별 응답을 `server.use`로 덮어쓴다.
 */
export const createNodeFieldsHandlers = ({ delayMs }: NodeFieldsHandlersOptions = {}): HttpHandler[] => [
	http.get(NODE_FIELDS_PATH, async ({ params, request }) => {
		if (delayMs) await delay(delayMs)
		const source = `${String(params.app)}.${String(params.resource)}`
		const sheetId = new URL(request.url).searchParams.get('sheet_id') ?? ''
		return nodeFieldsOk(source === 'google.sheet_columns' ? (SHEET_COLUMNS_BY_SHEET_ID[sheetId] ?? []) : [])
	}),
]

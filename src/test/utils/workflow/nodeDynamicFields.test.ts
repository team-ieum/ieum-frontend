import { describe, expect, it } from 'vitest'
import { googleSheetsAppendEntryFixture } from '@/mocks/fixtures/nodeCatalog'
import type { NodeCatalogField, NodeCatalogInputField } from '@/types/nodeCatalog'
import type { WorkflowNodeDto } from '@/types/workflowList'
import {
	getDynamicFieldOrphans,
	getDynamicFieldsBlockedMessage,
	getDynamicFieldsSource,
	isDynamicFieldsField,
	toDynamicInputFields,
} from '@/utils/workflow/nodeDynamicFields'

const entry = googleSheetsAppendEntryFixture
const [spreadsheetField, sheetField, columnsField] = entry.inputFields as NodeCatalogInputField[]

const createNode = (config: Record<string, unknown>): WorkflowNodeDto => ({
	id: 'sheets-1',
	type: 'ACTION',
	event: entry.id,
	label: '시트에 행 추가',
	config,
})

const fields: NodeCatalogField[] = [
	{ key: 'A', title: '이름 (A)', type: 'string', required: false },
	{ key: 'B', title: '이메일 (B)', type: 'string', required: false },
]

describe('isDynamicFieldsField', () => {
	it('fieldsSource가 있는 dict 칸만 동적 칸으로 본다', () => {
		expect(isDynamicFieldsField(columnsField)).toBe(true)
		expect(isDynamicFieldsField({ ...columnsField, fieldsSource: undefined })).toBe(false)
		expect(isDynamicFieldsField({ ...columnsField, type: 'object' })).toBe(false)
		expect(isDynamicFieldsField(sheetField)).toBe(false)
	})
})

describe('getDynamicFieldsSource', () => {
	it('동적 칸이 아니면 undefined다', () => {
		expect(getDynamicFieldsSource(entry, createNode({}), spreadsheetField)).toBeUndefined()
	})

	it('부모 칸이 모두 차면 fieldsInputs 순서대로 쿼리 값을 모으고 워크시트 "0"도 값으로 본다', () => {
		expect(getDynamicFieldsSource(entry, createNode({ spreadsheet_id: 'sheet-abc', sheet_id: '0' }), columnsField)).toEqual({
			source: 'google.sheet_columns',
			inputsState: { status: 'ready', inputs: { spreadsheet_id: 'sheet-abc', sheet_id: '0' } },
		})
	})

	it.each([
		['비었으면', { spreadsheet_id: 'sheet-abc' }, { status: 'blocked', reason: 'empty', parentTitle: '워크시트' }],
		[
			'참조식이면',
			{ spreadsheet_id: '{{nodes.a.output.id}}', sheet_id: '0' },
			{ status: 'blocked', reason: 'reference', parentTitle: '스프레드시트' },
		],
	])('부모 칸이 %s 막힌 상태와 그 칸 이름을 돌려준다', (_, config, inputsState) => {
		expect(getDynamicFieldsSource(entry, createNode(config), columnsField)?.inputsState).toEqual(inputsState)
	})
})

describe('getDynamicFieldsBlockedMessage', () => {
	it('막힌 이유별 안내를 만들고 준비됐으면 null이다', () => {
		expect(getDynamicFieldsBlockedMessage({ status: 'blocked', reason: 'empty', parentTitle: '워크시트' })).toBe(
			"'워크시트' 칸을 먼저 채우면 칸이 나타나요."
		)
		expect(getDynamicFieldsBlockedMessage({ status: 'blocked', reason: 'reference', parentTitle: '워크시트' })).toContain(
			'참조식이라 칸을 불러올 수 없어요'
		)
		expect(getDynamicFieldsBlockedMessage({ status: 'ready', inputs: {} })).toBeNull()
	})
})

describe('toDynamicInputFields', () => {
	it('응답 칸을 dict 칸 아래 path의 설정 칸으로 바꾸고 칸 정의는 그대로 둔다', () => {
		expect(toDynamicInputFields(columnsField, fields)).toEqual([
			{ ...fields[0], path: 'config.columns.A' },
			{ ...fields[1], path: 'config.columns.B' },
		])
	})
})

describe('getDynamicFieldOrphans', () => {
	it('받은 목록에 없는 저장 key만 저장 순서대로 모으고, 저장된 이름이 있으면 key를 덧붙이지 않고 없으면 key로 보여 준다', () => {
		expect(getDynamicFieldOrphans({ Z: '옛 값', A: '홍길동', AA: 3 }, fields, { Z: '옛 열 (Z)' })).toEqual([
			{ key: 'Z', label: '옛 열 (Z)', text: '옛 열 (Z): 옛 값', value: '옛 값' },
			{ key: 'AA', label: 'AA', text: 'AA: 3', value: 3 },
		])
	})

	it('상속 속성 이름인 key는 저장 이름 객체의 상속 값을 이름으로 집지 않는다', () => {
		const values = JSON.parse('{"constructor": "값1", "__proto__": "값2"}') as Record<string, unknown>

		expect(getDynamicFieldOrphans(values, fields, { A: '이름 (A)' }).map(orphan => orphan.label)).toEqual([
			'constructor',
			'__proto__',
		])
	})

	it('저장값이 객체가 아니면 빈 목록이다', () => {
		expect(getDynamicFieldOrphans('{{nodes.a.output.row}}', fields, undefined)).toEqual([])
	})
})

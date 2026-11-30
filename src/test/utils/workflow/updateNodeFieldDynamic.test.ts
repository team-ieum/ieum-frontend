import { describe, expect, it } from 'vitest'
import { googleSheetsAppendEntryFixture } from '@/mocks/fixtures/nodeCatalog'
import type { NodeCatalogInputField } from '@/types/nodeCatalog'
import type { WorkflowNodeDto } from '@/types/workflowList'
import { getFieldName, updateDynamicFieldValue, updateNodeField } from '@/utils/workflow/updateNodeField'

// 동적 칸(`fieldsSource`) 저장 모양: config.<칸> = {안쪽 key: 값}, 이름은 config._names.<칸>.<안쪽 key>.
const entry = googleSheetsAppendEntryFixture
const [spreadsheetField, sheetField, columnsField] = entry.inputFields as NodeCatalogInputField[]

const createNode = (config: Record<string, unknown>): WorkflowNodeDto => ({
	id: 'sheets-1',
	type: 'ACTION',
	event: entry.id,
	label: '시트에 행 추가',
	config,
})

const filledConfig = {
	brand: 'google',
	spreadsheet_id: 'sheet-abc',
	sheet_id: '0',
	columns: { A: '홍길동', C: '{{nodes.t.output.email}}' },
	_names: { spreadsheet_id: '고객 명단', sheet_id: 'Sheet1', columns: { A: '이름 (A)', C: '(제목 없음) (C)' } },
}

describe('updateDynamicFieldValue', () => {
	it('값을 넣으면 안쪽 key와 그 칸 이름을 함께 저장하고 다른 config는 그대로 둔다', () => {
		const next = updateDynamicFieldValue(
			createNode({ brand: 'google', sheet_id: '0' }),
			columnsField,
			'A',
			'홍길동',
			'이름 (A)'
		)

		expect(next.config).toEqual({
			brand: 'google',
			sheet_id: '0',
			columns: { A: '홍길동' },
			_names: { columns: { A: '이름 (A)' } },
		})
	})

	it('다른 key를 넣거나 바꿔도 기존 key는 남는다', () => {
		const next = updateDynamicFieldValue(createNode(filledConfig), columnsField, 'B', 'a@b.c', '이메일 (B)')

		expect(next.config.columns).toEqual({ A: '홍길동', C: '{{nodes.t.output.email}}', B: 'a@b.c' })
		expect((next.config._names as Record<string, unknown>).columns).toEqual({
			A: '이름 (A)',
			C: '(제목 없음) (C)',
			B: '이메일 (B)',
		})
	})

	it('key 하나를 비우면 그 값과 이름만 지운다', () => {
		const next = updateDynamicFieldValue(createNode(filledConfig), columnsField, 'C', undefined)

		expect(next.config.columns).toEqual({ A: '홍길동' })
		expect(next.config._names).toEqual({ spreadsheet_id: '고객 명단', sheet_id: 'Sheet1', columns: { A: '이름 (A)' } })
	})

	it('마지막 key를 비우면 칸과 그 이름 객체를 지우고, 남은 이름이 없으면 _names도 지운다', () => {
		const next = updateDynamicFieldValue(
			createNode({ columns: { A: '홍길동' }, _names: { columns: { A: '이름 (A)' } } }),
			columnsField,
			'A',
			undefined
		)

		expect(next.config).toEqual({})
	})

	it('숫자뿐인 key와 __proto__ key도 일반 객체 속성으로 저장한다', () => {
		let next = updateDynamicFieldValue(createNode({}), columnsField, '12', '값', '열 12')
		next = updateDynamicFieldValue(next, columnsField, '__proto__', '다른 값', '특수')

		const columns = next.config.columns as Record<string, unknown>
		expect(Array.isArray(columns)).toBe(false)
		expect(Object.getPrototypeOf(columns)).toBe(Object.prototype)
		expect(Object.entries(columns)).toEqual([
			['12', '값'],
			['__proto__', '다른 값'],
		])
	})

	it('원본 노드를 바꾸지 않는다', () => {
		const node = createNode(filledConfig)
		updateDynamicFieldValue(node, columnsField, 'A', '김철수', '이름 (A)')

		expect(node.config.columns).toEqual({ A: '홍길동', C: '{{nodes.t.output.email}}' })
	})
})

describe('updateNodeField의 동적 칸 연쇄 비우기', () => {
	it('워크시트를 바꾸면 채운 열 값과 열 이름을 함께 지운다', () => {
		const next = updateNodeField(createNode(filledConfig), entry, sheetField, '1', '매출')

		expect(next.config).toEqual({
			brand: 'google',
			spreadsheet_id: 'sheet-abc',
			sheet_id: '1',
			_names: { spreadsheet_id: '고객 명단', sheet_id: '매출' },
		})
	})

	it('지금과 같은 워크시트를 다시 고르면 열 값은 두고 표시 이름만 바꾼다', () => {
		const next = updateNodeField(createNode(filledConfig), entry, sheetField, '0', '시트1')

		expect(next.config).toEqual({ ...filledConfig, _names: { ...filledConfig._names, sheet_id: '시트1' } })
	})

	it('지금과 같은 스프레드시트를 다시 고르면 워크시트와 열을 지우지 않는다', () => {
		const next = updateNodeField(createNode(filledConfig), entry, spreadsheetField, 'sheet-abc', '고객 명단')

		expect(next.config).toEqual(filledConfig)
	})

	it('스프레드시트를 바꾸면 워크시트와 열을 함께 지운다', () => {
		const next = updateNodeField(createNode(filledConfig), entry, spreadsheetField, 'sheet-new', '새 시트')

		expect(next.config).toEqual({ brand: 'google', spreadsheet_id: 'sheet-new', _names: { spreadsheet_id: '새 시트' } })
	})
})

describe('getFieldName의 동적 칸', () => {
	it('동적 칸은 안쪽 key별 이름 객체(문자열 이름만)를 돌려준다', () => {
		const node = createNode({ _names: { columns: { A: '이름 (A)', B: 3 } } })

		expect(getFieldName(node, columnsField)).toEqual({ A: '이름 (A)' })
	})
})

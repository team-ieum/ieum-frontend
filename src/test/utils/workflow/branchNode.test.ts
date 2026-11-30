import { describe, expect, it } from 'vitest'
import { branchIfEntryFixture } from '@/mocks/fixtures/nodeCatalog'
import type { WorkflowNodeDto } from '@/types/workflowList'
import {
	convertLegacyBranchConfig,
	countMissingBranchFields,
	createBranchKey,
	createBranchNodeConfig,
	getBranchHandleRemap,
	getBranchHandles,
	isBranchFieldHidden,
	readBranches,
	withBranchPalettePresets,
} from '@/utils/workflow/branchNode'
import { createWorkflowNodeFromCatalogEntry } from '@/utils/workflow/nodeCatalog'

const BRANCH_KEY_PATTERN = /^b_[0-9a-f]{8}$/

const branch = (
	key: string,
	name: string,
	rules: unknown[] = [{ left: '{{nodes.t.output.subject}}', operator: 'contains', right: '긴급' }]
) => ({
	key,
	name,
	match: 'all',
	rules,
})

const createBranchNode = (config: Record<string, unknown>): WorkflowNodeDto => ({
	id: 'branch-1',
	type: 'CONDITION',
	event: 'branch.if',
	label: '조건 분기',
	config,
})

const fieldOf = (key: string) => {
	const field = branchIfEntryFixture.inputFields.find(item => item.key === key)
	if (!field) throw new Error(`없는 칸: ${key}`)
	return field
}

describe('getBranchHandles', () => {
	it('갈래마다 핸들을 위에서부터 만들고 마지막에 그 외 핸들을 둔다', () => {
		const node = createBranchNode({ branches: [branch('b_aaaa0001', '긴급'), branch('b_aaaa0002', '')] })

		expect(getBranchHandles(node)).toEqual([
			{ id: 'b_aaaa0001', label: '긴급' },
			{ id: 'b_aaaa0002', label: '갈래 2' },
			{ id: 'else', label: '그 외' },
		])
	})

	it('아무 갈래도 안 맞으면 멈추기로 두면 그 외 핸들을 만들지 않는다', () => {
		const node = createBranchNode({ branches: [branch('b_aaaa0001', '맞을 때')], otherwise: 'stop' })

		expect(getBranchHandles(node)).toEqual([{ id: 'b_aaaa0001', label: '맞을 때' }])
	})

	it('key가 비었거나 앞 갈래와 겹치는 갈래는 엣지를 구분할 수 없어 핸들을 만들지 않는다', () => {
		const node = createBranchNode({
			branches: [branch('b_aaaa0001', '첫째'), branch('', '빈 key'), branch('b_aaaa0001', '겹침')],
		})

		expect(getBranchHandles(node)?.map(handle => handle.id)).toEqual(['b_aaaa0001', 'else'])
	})

	it('갈래가 없는 레거시 분기 노드는 참·그 외 핸들을 쓴다', () => {
		const node = createBranchNode({ operator: 'equals', left: 'a', right: 'b' })

		expect(getBranchHandles(node)).toEqual([
			{ id: 'true', label: '참' },
			{ id: 'false', label: '그 외' },
		])
	})

	it('분기 노드가 아니면 핸들 목록이 없다', () => {
		expect(getBranchHandles({ event: 'slack_bot.send_channel_message', config: { branches: [] } })).toBeUndefined()
	})
})

describe('createBranchKey', () => {
	it('b_와 소문자 hex 8자로 만들고 이미 있는 key와 겹치지 않는다', () => {
		const keys = new Set<string>()
		for (let index = 0; index < 50; index += 1) {
			const key = createBranchKey(keys)
			expect(key).toMatch(BRANCH_KEY_PATTERN)
			expect(keys.has(key)).toBe(false)
			keys.add(key)
		}
	})
})

describe('createBranchNodeConfig', () => {
	it('갈래가 없는 fixed config로 만들면 빈 조건 하나를 가진 갈래로 시작한다', () => {
		const config = createBranchNodeConfig({})

		expect(config).toEqual({
			branches: [
				{
					key: expect.stringMatching(BRANCH_KEY_PATTERN),
					name: '갈래 1',
					match: 'all',
					rules: [{ left: '', operator: 'equals', right: '' }],
				},
			],
		})
	})

	it('key를 비운 갈래에는 새 key를 채우고 이미 있는 key는 그대로 둔다', () => {
		const fixed = { branches: [branch('', '맞을 때'), branch('b_keep0001', '유지')], otherwise: 'stop' }

		const config = createBranchNodeConfig(fixed)
		const [first, second] = config.branches as Array<{ key: string }>

		expect(first.key).toMatch(BRANCH_KEY_PATTERN)
		expect(second.key).toBe('b_keep0001')
		expect(config.otherwise).toBe('stop')
		// 원본 fixed는 노드마다 복사해 쓰므로 바꾸지 않는다.
		expect(fixed.branches[0].key).toBe('')
	})
})

describe('팔레트 프리셋과 새 노드', () => {
	it('분기 항목 바로 뒤에 조건이 맞을 때만 계속 프리셋을 넣는다', () => {
		const other = { ...branchIfEntryFixture, id: 'http.request', title: 'HTTP 요청' }

		const entries = withBranchPalettePresets([branchIfEntryFixture, other])

		expect(entries.map(entry => entry.title)).toEqual(['조건 분기', '조건이 맞을 때만 계속', 'HTTP 요청'])
		expect(entries[1].id).toBe('branch.if')
	})

	it('프리셋으로 만든 노드는 key를 채운 갈래 하나와 멈추기 설정으로 시작하고 노드마다 key가 다르다', () => {
		const [, preset] = withBranchPalettePresets([branchIfEntryFixture])

		const first = createWorkflowNodeFromCatalogEntry(preset, { x: 0, y: 0 }, 'node-1')
		const second = createWorkflowNodeFromCatalogEntry(preset, { x: 0, y: 0 }, 'node-2')

		expect(first).toMatchObject({ event: 'branch.if', label: '조건이 맞을 때만 계속' })
		expect(first.config).toEqual({
			branches: [
				{
					key: expect.stringMatching(BRANCH_KEY_PATTERN),
					name: '맞을 때',
					match: 'all',
					rules: [{ left: '', operator: 'equals', right: '' }],
				},
			],
			otherwise: 'stop',
		})
		expect(getBranchHandles(first)).toHaveLength(1)
		expect((first.config.branches as Array<{ key: string }>)[0].key).not.toBe(
			(second.config.branches as Array<{ key: string }>)[0].key
		)
	})
})

describe('readBranches', () => {
	it('문자열이 아닌 기준값은 빼고 모르는 키는 그대로 둔다', () => {
		const branches = readBranches({
			branches: [{ key: 'b_aaaa0001', name: '숫자', rules: [{ left: 'a', operator: 'equals', right: 7, note: '유지' }] }],
		})

		expect(branches?.[0].rules).toEqual([{ left: 'a', operator: 'equals', note: '유지' }])
	})
})

describe('convertLegacyBranchConfig', () => {
	it('기준값을 읽지 않는 비교 방식이면 옛 기준값을 옮기지 않는다', () => {
		const config = convertLegacyBranchConfig({ operator: 'isEmpty', left: 'a', right: '남은 값' })

		expect((config.branches as Array<{ rules: unknown[] }>)[0].rules).toEqual([{ left: 'a', operator: 'isEmpty' }])
	})

	it('레거시 3칸을 첫 갈래의 조건으로 옮기고 옛 칸을 지운다', () => {
		const config = convertLegacyBranchConfig({
			operator: 'contains',
			left: '{{nodes.t.output.subject}}',
			right: '긴급',
			caseSensitive: true,
		})

		expect(config).toEqual({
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
	})

	it('비교 방식이 비어 있으면 같음으로 옮긴다', () => {
		const config = convertLegacyBranchConfig({ left: 'a' })

		expect((config.branches as Array<{ rules: unknown[] }>)[0].rules).toEqual([{ left: 'a', operator: 'equals' }])
	})
})

describe('getBranchHandleRemap', () => {
	const twoBranches = createBranchNode({ branches: [branch('b_aaaa0001', '긴급'), branch('b_aaaa0002', '고액')] })

	it('갈래를 지우면 그 갈래 핸들만 지울 대상으로 표시한다', () => {
		const next = createBranchNode({ branches: [branch('b_aaaa0002', '고액')] })

		expect([...getBranchHandleRemap(twoBranches, next)]).toEqual([['b_aaaa0001', null]])
	})

	it('여기서 멈추기로 바꾸면 그 외 핸들을 지울 대상으로 표시한다', () => {
		const next = createBranchNode({ ...twoBranches.config, otherwise: 'stop' })

		expect([...getBranchHandleRemap(twoBranches, next)]).toEqual([['else', null]])
	})

	it('갈래 이름이나 조건만 바꾸면 옮길 핸들이 없다', () => {
		const next = createBranchNode({ branches: [branch('b_aaaa0001', '아주 긴급', []), branch('b_aaaa0002', '고액')] })

		expect(getBranchHandleRemap(twoBranches, next).size).toBe(0)
	})

	it('레거시를 갈래 방식으로 바꾸면 참은 첫 갈래로, 거짓은 그 외로 옮긴다', () => {
		const legacy = createBranchNode({ operator: 'equals', left: 'a' })
		const next = createBranchNode(convertLegacyBranchConfig(legacy.config))
		const firstKey = (next.config.branches as Array<{ key: string }>)[0].key

		expect(Object.fromEntries(getBranchHandleRemap(legacy, next))).toEqual({ true: firstKey, false: 'else' })
	})

	it('분기 노드가 아니면 빈 표다', () => {
		const node = { ...twoBranches, event: 'http.request' }

		expect(getBranchHandleRemap(node, { ...node, config: {} }).size).toBe(0)
	})
})

describe('countMissingBranchFields', () => {
	it('갈래 이름, 조건 없음, 조건의 비교할 값·비교 방식이 비면 하나씩 센다', () => {
		const node = createBranchNode({
			branches: [
				branch('b_aaaa0001', '', [{ left: '', operator: 'equals', right: '' }]),
				branch('b_aaaa0002', '빈 조건 목록', []),
				branch('b_aaaa0003', '채움', [{ left: '{{nodes.t.output.a}}', operator: '' }]),
			],
		})

		// 첫 갈래: 이름 + 비교할 값, 둘째: 조건 없음, 셋째: 비교 방식
		expect(countMissingBranchFields(node)).toBe(4)
	})

	it('레거시 노드는 세지 않는다', () => {
		expect(countMissingBranchFields(createBranchNode({ left: '' }))).toBe(0)
	})
})

describe('isBranchFieldHidden', () => {
	it('갈래가 있으면 레거시 3칸과 갈래 칸을 공통 칸 목록에서 숨기고 나머지는 보인다', () => {
		const node = createBranchNode({ branches: [] })
		const hidden = branchIfEntryFixture.inputFields.filter(field => isBranchFieldHidden(node, field)).map(field => field.key)

		expect(hidden).toEqual(['operator', 'left', 'right', 'branches'])
	})

	it('레거시 노드는 갈래 칸과 갈래 전용 칸(여러 갈래가 맞으면·아무 갈래도 안 맞으면)을 숨긴다', () => {
		const node = createBranchNode({ operator: 'equals' })
		const hidden = branchIfEntryFixture.inputFields.filter(field => isBranchFieldHidden(node, field)).map(field => field.key)

		expect(hidden).toEqual(['branches', 'pick', 'otherwise'])
	})

	it('분기 노드가 아니면 숨기지 않는다', () => {
		const node = { ...createBranchNode({}), event: 'http.request' }

		expect(isBranchFieldHidden(node, fieldOf('operator'))).toBe(false)
	})
})

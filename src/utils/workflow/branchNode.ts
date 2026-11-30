import type { NodeCatalogEntry, NodeCatalogInputField } from '@/types/nodeCatalog'
import type { BranchDefinition, BranchHandle, BranchRule } from '@/types/workflowBranch'
import type { WorkflowNodeDto } from '@/types/workflowList'
import { isPlainObject } from '@/utils/workflow/isPlainObject'

/**
 * 분기 노드(`branch.if`) config 규칙. 카탈로그 SCHEMA '내장 노드'와 BE `ConditionNodeExecutor`를 따른다.
 * `config.branches`가 배열이면 새 모양(갈래), 아니면 레거시 3칸(`operator`·`left`·`right`)이다.
 * 엣지 `conditionType`은 새 모양이면 갈래 key 또는 `else`, 레거시면 `true`·`false`다.
 */

export const BRANCH_IF_EVENT = 'branch.if'
/** 아무 갈래도 맞지 않을 때 가는 '그 외' 핸들 id. BE 예약어라 갈래 key로 쓰지 않는다. */
export const ELSE_BRANCH_KEY = 'else'
const LEGACY_TRUE_KEY = 'true'
const LEGACY_FALSE_KEY = 'false'
/** '그 외' 핸들·갈래의 화면 이름. 엣지 라벨과 판단 근거가 함께 쓴다. */
export const ELSE_BRANCH_LABEL = '그 외'
const LEGACY_TRUE_LABEL = '참'
const OTHERWISE_STOP = 'stop'

/** BE `ConditionNodeExecutor` 상한. 넘으면 실행 때 노드가 실패한다. */
export const MAX_BRANCHES = 10
export const MAX_BRANCH_RULES = 10

const RESERVED_BRANCH_KEYS = new Set([ELSE_BRANCH_KEY, LEGACY_TRUE_KEY, LEGACY_FALSE_KEY])
const LEGACY_FIELD_KEYS = new Set(['operator', 'left', 'right'])
// 레거시 노드는 갈래 하나(참)와 그 외(거짓)로만 읽혀 갈래 고르기·멈추기 칸이 뜻이 없다.
const BRANCH_ONLY_FIELD_KEYS = new Set(['pick', 'otherwise'])
const BRANCHES_FIELD_KEY = 'branches'
const OPERATORS_WITHOUT_RIGHT = new Set(['isTrue', 'isFalse', 'isEmpty', 'isNotEmpty'])
const DEFAULT_OPERATOR = 'equals'
const DEFAULT_MATCH = 'all'
const CONVERTED_BRANCH_NAME = '맞을 때'

type BranchNodeSource = Pick<WorkflowNodeDto, 'event' | 'config'>

const readString = (value: unknown) => (typeof value === 'string' ? value : '')

export const isBranchNode = (node: Pick<WorkflowNodeDto, 'event'>) => node.event === BRANCH_IF_EVENT

/** 갈래로 판단하는 새 모양 분기 노드인지. 빈 배열도 새 모양이다(그 외 핸들만 있다). */
const hasBranchList = (node: BranchNodeSource) => isBranchNode(node) && Array.isArray(node.config.branches)

/** 레거시 3칸으로 판단하는 분기 노드인지. */
export const isLegacyBranchNode = (node: BranchNodeSource) => isBranchNode(node) && !Array.isArray(node.config.branches)

const readRule = (value: unknown): BranchRule => {
	// 문자열이 아닌 기준값은 `BranchRule.right` 계약에 맞지 않아 빼고, 그 밖의 모르는 키는 그대로 둔다.
	const { right, ...rule } = isPlainObject(value) ? value : {}
	return {
		...rule,
		left: readString(rule.left),
		operator: readString(rule.operator),
		...(typeof right === 'string' ? { right } : {}),
	}
}

const readBranch = (value: unknown): BranchDefinition => {
	const branch = isPlainObject(value) ? value : {}
	return {
		...branch,
		key: readString(branch.key),
		name: readString(branch.name),
		match: readString(branch.match) || DEFAULT_MATCH,
		rules: Array.isArray(branch.rules) ? branch.rules.map(readRule) : [],
	}
}

/**
 * `config.branches`를 갈래 목록으로 읽는다. 배열이 아니면(레거시) `undefined`다.
 * 모양이 어긋난 원소도 자리(index)를 지키도록 빈 값으로 읽고, 모르는 키는 그대로 둔다.
 */
export const readBranches = (config: Record<string, unknown>): BranchDefinition[] | undefined => {
	const { branches } = config
	return Array.isArray(branches) ? branches.map(readBranch) : undefined
}

/** 갈래 화면 이름. 이름을 비웠으면 순서로 부른다. */
export const getBranchDisplayName = (branch: Pick<BranchDefinition, 'name'>, index: number) =>
	branch.name.trim() || `갈래 ${index + 1}`

/**
 * 분기 노드의 출력 핸들 목록. 분기 노드가 아니면 `undefined`다.
 * 새 모양은 갈래마다 하나(위에서부터)와 '그 외'(`otherwise`가 `stop`이면 없음), 레거시는 '참'·'그 외'다.
 * key가 비었거나 앞 갈래와 겹치는 갈래는 엣지를 구분할 수 없어 핸들을 만들지 않는다.
 */
export const getBranchHandles = (node: BranchNodeSource): BranchHandle[] | undefined => {
	if (!isBranchNode(node)) return undefined
	const branches = readBranches(node.config)
	if (!branches) {
		return [
			{ id: LEGACY_TRUE_KEY, label: LEGACY_TRUE_LABEL },
			{ id: LEGACY_FALSE_KEY, label: ELSE_BRANCH_LABEL },
		]
	}
	const seen = new Set<string>()
	const handles: BranchHandle[] = []
	branches.forEach((branch, index) => {
		if (!branch.key || seen.has(branch.key)) return
		seen.add(branch.key)
		handles.push({ id: branch.key, label: getBranchDisplayName(branch, index) })
	})
	if (node.config.otherwise !== OTHERWISE_STOP) handles.push({ id: ELSE_BRANCH_KEY, label: ELSE_BRANCH_LABEL })
	return handles
}

const toHex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')

/** 새 갈래 key(`b_` + 소문자 hex 8자). `existingKeys`와 겹치지 않을 때까지 다시 만든다. */
export const createBranchKey = (existingKeys: ReadonlySet<string> = new Set()) => {
	let key: string
	do {
		key = `b_${toHex(crypto.getRandomValues(new Uint8Array(4)))}`
	} while (existingKeys.has(key))
	return key
}

/** 비교 방식만 정한 빈 조건. */
export const createBranchRule = (): BranchRule => ({ left: '', operator: DEFAULT_OPERATOR, right: '' })

/** 빈 조건 하나를 가진 새 갈래. */
export const createBranch = (existingKeys: ReadonlySet<string>, name: string): BranchDefinition => ({
	key: createBranchKey(existingKeys),
	name,
	match: DEFAULT_MATCH,
	rules: [createBranchRule()],
})

/**
 * 팔레트에서 만드는 분기 노드의 config. 갈래가 없으면 빈 갈래 하나를 넣어 새 모양으로 시작하고
 * (갈래가 없으면 BE가 레거시로 읽는다), 프리셋처럼 key를 비워 둔 갈래에는 새 key를 채운다.
 */
export const createBranchNodeConfig = (fixedConfig: Record<string, unknown>): Record<string, unknown> => {
	const config = structuredClone(fixedConfig)
	const branches = readBranches(config)
	if (!branches) return { ...config, branches: [createBranch(new Set(), '갈래 1')] }
	const keys = new Set(branches.map(branch => branch.key).filter(Boolean))
	return {
		...config,
		branches: branches.map(branch => {
			if (branch.key && !RESERVED_BRANCH_KEYS.has(branch.key)) return branch
			const key = createBranchKey(keys)
			keys.add(key)
			return { ...branch, key }
		}),
	}
}

/**
 * 레거시 3칸을 갈래 하나로 옮긴 config. 옛 칸은 지운다(BE는 갈래가 있으면 옛 칸을 읽지 않는다).
 * 엣지의 `true`·`false`를 새 핸들로 옮기는 일은 `getBranchHandleRemap`이 맡는다.
 */
export const convertLegacyBranchConfig = (config: Record<string, unknown>): Record<string, unknown> => {
	const rest = Object.fromEntries(Object.entries(config).filter(([key]) => !LEGACY_FIELD_KEYS.has(key)))
	const right = config.right
	const operator = readString(config.operator) || DEFAULT_OPERATOR
	// 편집기는 기준값을 읽지 않는 비교에서 기준값 칸을 숨기므로, 옮기면 보이지 않는 값이 저장된다.
	const rule: BranchRule = {
		left: readString(config.left),
		operator,
		...(typeof right === 'string' && usesBranchRuleRight(operator) ? { right } : {}),
	}
	return {
		...rest,
		branches: [{ key: createBranchKey(), name: CONVERTED_BRANCH_NAME, match: DEFAULT_MATCH, rules: [rule] }],
	}
}

/**
 * 노드 config가 바뀌어 출력 핸들이 바뀔 때 기존 엣지 `conditionType`을 옮길 표(옛 핸들 id → 새 핸들 id, `null`이면 엣지 삭제).
 * - 레거시 → 새 모양(갈래 방식으로 바꾸기): `true`는 첫 갈래로, `false`는 '그 외'로(없으면 삭제) 옮긴다.
 * - 그 밖: 사라진 핸들의 엣지만 지운다. 원래 어느 핸들에도 맞지 않던 엣지는 표에 없어 그대로 남는다.
 * 분기 노드가 아니거나 바뀐 핸들이 없으면 빈 표다.
 */
export const getBranchHandleRemap = (prev: BranchNodeSource, next: BranchNodeSource): ReadonlyMap<string, string | null> => {
	const remap = new Map<string, string | null>()
	const prevHandles = getBranchHandles(prev)
	const nextHandles = getBranchHandles(next)
	if (!prevHandles || !nextHandles) return remap
	const nextIds = new Set(nextHandles.map(handle => handle.id))

	if (isLegacyBranchNode(prev) && hasBranchList(next)) {
		const firstBranch = nextHandles.find(handle => handle.id !== ELSE_BRANCH_KEY)
		remap.set(LEGACY_TRUE_KEY, firstBranch?.id ?? null)
		remap.set(LEGACY_FALSE_KEY, nextIds.has(ELSE_BRANCH_KEY) ? ELSE_BRANCH_KEY : null)
		return remap
	}
	prevHandles.forEach(handle => {
		if (!nextIds.has(handle.id)) remap.set(handle.id, null)
	})
	return remap
}

/** 기준값(`right`)을 쓰는 비교 방식인지. 비어 있음·참/거짓 비교는 기준값을 읽지 않는다. */
export const usesBranchRuleRight = (operator: string) => !OPERATORS_WITHOUT_RIGHT.has(operator)

/**
 * 갈래 편집기 안에서 비어 있는 필수 칸 수(갈래 이름, 조건 없음, 조건의 비교할 값·비교 방식).
 * 카탈로그는 이 칸들을 `branches` children의 `required`로만 알려 공통 필수 계산(object 칸 제외)에 잡히지 않는다.
 */
export const countMissingBranchFields = (node: BranchNodeSource) => {
	if (!hasBranchList(node)) return 0
	return (readBranches(node.config) ?? []).reduce((count, branch) => {
		const ruleCount = branch.rules.reduce(
			(sum, rule) => sum + (rule.left.trim() ? 0 : 1) + (rule.operator ? 0 : 1),
			branch.rules.length === 0 ? 1 : 0
		)
		return count + (branch.name.trim() ? 0 : 1) + ruleCount
	}, 0)
}

/**
 * 분기 노드 설정 패널의 공통 칸 목록에서 숨길 칸인지.
 * `branches`는 갈래 편집기가 따로 그리고, 새 모양이면 레거시 3칸을, 레거시면 갈래 전용 칸(`pick`·`otherwise`)을 숨긴다.
 */
export const isBranchFieldHidden = (node: BranchNodeSource, field: Pick<NodeCatalogInputField, 'key' | 'path'>) => {
	if (!isBranchNode(node) || field.path !== `config.${field.key}`) return false
	if (field.key === BRANCHES_FIELD_KEY) return true
	return hasBranchList(node) ? LEGACY_FIELD_KEYS.has(field.key) : BRANCH_ONLY_FIELD_KEYS.has(field.key)
}

const CONTINUE_IF_MATCHED_PRESET = {
	title: '조건이 맞을 때만 계속',
	description: '조건이 맞을 때만 뒤 단계를 실행하고, 맞지 않으면 여기서 멈춰요.',
	config: {
		// key는 노드를 만들 때 `createBranchNodeConfig`가 채운다.
		branches: [{ key: '', name: CONVERTED_BRANCH_NAME, match: DEFAULT_MATCH, rules: [createBranchRule()] }],
		otherwise: OTHERWISE_STOP,
	},
}

/**
 * 팔레트에 보여 줄 항목 목록. 분기 노드 항목 바로 뒤에 FE 프리셋 '조건이 맞을 때만 계속'을 넣는다.
 * 프리셋도 event는 `branch.if`이고 새 노드의 이름·config만 다르다.
 */
export const withBranchPalettePresets = (entries: NodeCatalogEntry[]): NodeCatalogEntry[] =>
	entries.flatMap(entry => {
		if (entry.id !== BRANCH_IF_EVENT) return [entry]
		const preset: NodeCatalogEntry = {
			...entry,
			title: CONTINUE_IF_MATCHED_PRESET.title,
			description: CONTINUE_IF_MATCHED_PRESET.description,
			fixed: { ...entry.fixed, config: { ...entry.fixed.config, ...structuredClone(CONTINUE_IF_MATCHED_PRESET.config) } },
		}
		return [entry, preset]
	})

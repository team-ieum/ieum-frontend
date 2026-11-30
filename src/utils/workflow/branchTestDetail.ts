import type { NodeCatalogEntry } from '@/types/nodeCatalog'
import type { BranchTestDetail } from '@/types/workflowBranch'
import { ELSE_BRANCH_KEY, ELSE_BRANCH_LABEL } from '@/utils/workflow/branchNode'
import { isPlainObject } from '@/utils/workflow/isPlainObject'

/** 분기 노드 출력의 엔진 예약 키(BE `ExecutionCursor.BRANCH_KEYS`). 참조할 수 없어 화면에 보이지 않는다. */
const BRANCH_KEYS_OUTPUT_KEY = '_branchKeys'

const isStringArray = (value: unknown): value is string[] => Array.isArray(value) && value.every(item => typeof item === 'string')

const readRuleDetail = (value: unknown) => {
	if (!isPlainObject(value)) return undefined
	const { left, operator, right, passed } = value
	if (typeof operator !== 'string' || typeof passed !== 'boolean') return undefined
	return {
		left: typeof left === 'string' ? left : String(left ?? ''),
		operator,
		...(right === undefined || right === null ? {} : { right: typeof right === 'string' ? right : String(right) }),
		passed,
	}
}

const readBranchDetail = (value: unknown) => {
	if (!isPlainObject(value)) return undefined
	const { key, name, matched, rules } = value
	if (typeof key !== 'string' || typeof matched !== 'boolean' || !Array.isArray(rules)) return undefined
	const ruleDetails = rules.map(readRuleDetail)
	if (ruleDetails.some(rule => rule === undefined)) return undefined
	return {
		key,
		name: typeof name === 'string' && name ? name : key,
		matched,
		rules: ruleDetails.filter(rule => rule !== undefined),
	}
}

/**
 * 노드 테스트 응답 `data.detail`을 분기 판단 근거로 읽는다. 모양이 다르면(분기 노드가 아니거나 서버 계약이 바뀜) `undefined`다.
 * 서버가 비교값을 숫자로 줄 때를 대비해 `left`·`right`는 문자열로 바꿔 둔다.
 */
const readBranchTestDetail = (value: unknown): BranchTestDetail | undefined => {
	if (!isPlainObject(value)) return undefined
	const { picked, branches, warnings } = value
	if (!isStringArray(picked) || !Array.isArray(branches)) return undefined
	const branchDetails = branches.map(readBranchDetail)
	if (branchDetails.some(branch => branch === undefined)) return undefined
	return {
		picked,
		branches: branchDetails.filter(branch => branch !== undefined),
		warnings: isStringArray(warnings) ? warnings : [],
	}
}

/** 화면에 보여 줄 노드 출력. 분기 노드의 엔진 예약 키(`_branchKeys`)를 뺀다. */
export const toVisibleNodeOutput = (output: Record<string, unknown>): Record<string, unknown> => {
	if (!(BRANCH_KEYS_OUTPUT_KEY in output)) return output
	return Object.fromEntries(Object.entries(output).filter(([key]) => key !== BRANCH_KEYS_OUTPUT_KEY))
}

/** 판단 근거 화면 모델. 비교 방식은 카탈로그 이름, 고른 갈래는 이름으로 바꿔 둔다. */
export type BranchTestDetailView = {
	/** 고른 갈래 이름들. '그 외'로 갔으면 `['그 외']`, 멈췄으면 빈 목록이다. */
	pickedNames: string[]
	branches: Array<{
		key: string
		name: string
		matched: boolean
		isPicked: boolean
		rules: Array<{ left: string; operatorLabel: string; right?: string; passed: boolean }>
	}>
	warnings: string[]
}

// 비교 방식 이름은 카탈로그 `branches` › `rules` › `operator` 선택지를 쓴다. 모르는 값은 원문으로 보여 준다.
const getOperatorNames = (entry: NodeCatalogEntry | undefined) => {
	const branchesField = entry?.inputFields.find(field => field.key === 'branches')
	const rulesField = branchesField?.children?.find(child => child.key === 'rules')
	const operatorField = rulesField?.children?.find(child => child.key === 'operator')
	return new Map((operatorField?.choices ?? []).map(choice => [choice.id, choice.name]))
}

/**
 * 노드 테스트 응답 `detail`을 판단 근거 화면 모델로 바꾼다. 분기 판단 근거가 아니면 `undefined`다.
 * `entry`는 비교 방식 이름을 찾을 분기 노드 카탈로그 항목이다.
 */
export const toBranchTestDetailView = (value: unknown, entry: NodeCatalogEntry | undefined): BranchTestDetailView | undefined => {
	const detail = readBranchTestDetail(value)
	if (!detail) return undefined
	const operatorNames = getOperatorNames(entry)
	const picked = new Set(detail.picked)
	const branchNames = new Map(detail.branches.map(branch => [branch.key, branch.name]))
	return {
		pickedNames: detail.picked.map(key => (key === ELSE_BRANCH_KEY ? ELSE_BRANCH_LABEL : (branchNames.get(key) ?? key))),
		branches: detail.branches.map(branch => ({
			key: branch.key,
			name: branch.name,
			matched: branch.matched,
			isPicked: picked.has(branch.key),
			rules: branch.rules.map(rule => ({
				left: rule.left,
				operatorLabel: operatorNames.get(rule.operator) ?? rule.operator,
				...(rule.right === undefined ? {} : { right: rule.right }),
				passed: rule.passed,
			})),
		})),
		warnings: detail.warnings,
	}
}

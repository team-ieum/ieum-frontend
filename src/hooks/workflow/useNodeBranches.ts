import type { NodeCatalogEntry, NodeCatalogField, NodeCatalogInputField } from '@/types/nodeCatalog'
import type { WorkflowNodeDto } from '@/types/workflowList'
import {
	convertLegacyBranchConfig,
	createBranch,
	createBranchRule,
	getBranchDisplayName,
	isBranchNode,
	isLegacyBranchNode,
	MAX_BRANCH_RULES,
	MAX_BRANCHES,
	readBranches,
	usesBranchRuleRight,
} from '@/utils/workflow/branchNode'
import { deleteAtPath, getAtPath, setAtPath } from '@/utils/workflow/objectPath'

const BRANCHES_PATH = 'config.branches'
const BRANCH_FIELD_KEYS = ['name', 'match'] as const
const RULE_FIELD_KEYS = ['left', 'operator', 'right'] as const

/** 갈래 편집기에 그릴 칸 하나. `field.path`는 노드 안 실제 경로라 서버 검사 오류도 이 path로 찾는다. */
type NodeBranchField = {
	field: NodeCatalogInputField
	value: unknown
}

type NodeBranchRule = {
	path: string
	fields: NodeBranchField[]
}

export type NodeBranch = {
	/** React key. 갈래 key가 비었거나 겹치면 순서로 대신한다. */
	id: string
	path: string
	title: string
	fields: NodeBranchField[]
	rules: NodeBranchRule[]
	/** 조건 목록 경로(`config.branches.<i>.rules`). 조건 수 같은 목록 오류가 붙는다. */
	rulesPath: string
	canAddRule: boolean
}

type UseNodeBranchesOptions = {
	node: WorkflowNodeDto
	entry: NodeCatalogEntry | undefined
	onNodeChange: (node: WorkflowNodeDto) => void
}

const findChild = (field: NodeCatalogField | undefined, key: string) => field?.children?.find(child => child.key === key)

const toInputField = (field: NodeCatalogField, path: string): NodeCatalogInputField => ({ ...field, path })

/**
 * 분기 노드(`branch.if`) 갈래 편집기가 그릴 갈래·조건 칸과 편집 콜백을 만든다.
 * 분기 노드가 아니거나 카탈로그에 `branches` 칸이 없으면 `undefined`다.
 * 레거시 노드(`branches` 없음)는 갈래 방식으로 바꾸는 콜백만 준다. 칸 정의(제목·선택지)는 카탈로그 `branches` children을 쓴다.
 * 갈래를 지워 사라진 핸들의 엣지 정리는 노드 변경을 받는 쪽이 `getBranchHandleRemap`으로 맡는다.
 */
export const useNodeBranches = ({ node, entry, onNodeChange }: UseNodeBranchesOptions) => {
	const branchesField = entry?.inputFields.find(field => field.path === BRANCHES_PATH)
	if (!entry || !branchesField || !isBranchNode(node)) return undefined

	const field = branchesField
	if (isLegacyBranchNode(node)) {
		return {
			kind: 'legacy' as const,
			field,
			convert: () => onNodeChange({ ...node, config: convertLegacyBranchConfig(node.config) }),
		}
	}

	const branches = readBranches(node.config) ?? []
	const rulesField = findChild(branchesField, 'rules')
	const write = (nextBranches: unknown[]) => onNodeChange(setAtPath(node, BRANCHES_PATH, nextBranches))
	const rawBranches = (): unknown[] => {
		const value = getAtPath(node, BRANCHES_PATH)
		return Array.isArray(value) ? value : []
	}

	const seenIds = new Set<string>()
	const branchViews: NodeBranch[] = branches.map((branch, index) => {
		const path = `${BRANCHES_PATH}.${index}`
		const id = branch.key && !seenIds.has(branch.key) ? branch.key : `index-${index}`
		seenIds.add(id)
		const fields = BRANCH_FIELD_KEYS.flatMap(key => {
			const child = findChild(branchesField, key)
			return child ? [{ field: toInputField(child, `${path}.${key}`), value: getAtPath(node, `${path}.${key}`) }] : []
		})
		const rules = branch.rules.map((rule, ruleIndex) => {
			const rulePath = `${path}.rules.${ruleIndex}`
			const ruleFields = RULE_FIELD_KEYS.flatMap(key => {
				// 비어 있음·참/거짓 비교는 기준값을 읽지 않아 칸을 숨긴다.
				if (key === 'right' && !usesBranchRuleRight(rule.operator)) return []
				const child = findChild(rulesField, key)
				return child
					? [{ field: toInputField(child, `${rulePath}.${key}`), value: getAtPath(node, `${rulePath}.${key}`) }]
					: []
			})
			return { path: rulePath, fields: ruleFields }
		})
		return {
			id,
			path,
			title: getBranchDisplayName(branch, index),
			fields,
			rules,
			rulesPath: `${path}.rules`,
			canAddRule: branch.rules.length < MAX_BRANCH_RULES,
		}
	})

	return {
		kind: 'branches' as const,
		field,
		branches: branchViews,
		/** 서버 검사 오류를 붙일 칸 path 전부. 갈래·조건 카드와 각 칸이 자기 path의 오류를 보여 준다. */
		paths: [
			BRANCHES_PATH,
			...branchViews.flatMap(branch => [
				branch.path,
				branch.rulesPath,
				...branch.fields.map(item => item.field.path),
				...branch.rules.flatMap(rule => [rule.path, ...rule.fields.map(item => item.field.path)]),
			]),
		],
		canAddBranch: branches.length < MAX_BRANCHES,
		addBranch: () => {
			if (branches.length >= MAX_BRANCHES) return
			const keys = new Set(branches.map(branch => branch.key).filter(Boolean))
			write([...rawBranches(), createBranch(keys, `갈래 ${branches.length + 1}`)])
		},
		removeBranch: (index: number) => write(rawBranches().filter((_, itemIndex) => itemIndex !== index)),
		/** `direction`이 -1이면 위로, 1이면 아래로 한 칸 옮긴다. 끝을 넘으면 그대로 둔다. */
		moveBranch: (index: number, direction: -1 | 1) => {
			const target = index + direction
			const items = rawBranches()
			if (target < 0 || target >= items.length) return
			const next = [...items]
			;[next[index], next[target]] = [next[target], next[index]]
			write(next)
		},
		addRule: (index: number) => {
			const branch = branches[index]
			if (!branch || branch.rules.length >= MAX_BRANCH_RULES) return
			onNodeChange(setAtPath(node, `${BRANCHES_PATH}.${index}.rules`, [...getRules(node, index), createBranchRule()]))
		},
		removeRule: (index: number, ruleIndex: number) =>
			onNodeChange(
				setAtPath(
					node,
					`${BRANCHES_PATH}.${index}.rules`,
					getRules(node, index).filter((_, itemIndex) => itemIndex !== ruleIndex)
				)
			),
		/** 갈래·조건 칸 값을 바꾼다. `undefined`면 키를 지운다. 기준값을 읽지 않는 비교 방식으로 바꾸면 기준값도 지운다. */
		changeField: (target: NodeCatalogInputField, value: unknown) => {
			let next = value === undefined ? deleteAtPath(node, target.path) : setAtPath(node, target.path, value)
			if (target.key === 'operator' && typeof value === 'string' && !usesBranchRuleRight(value)) {
				next = deleteAtPath(next, target.path.replace(/\.operator$/, '.right'))
			}
			onNodeChange(next)
		},
	}
}

const getRules = (node: WorkflowNodeDto, index: number): unknown[] => {
	const rules = getAtPath(node, `${BRANCHES_PATH}.${index}.rules`)
	return Array.isArray(rules) ? rules : []
}

export type NodeBranches = NonNullable<ReturnType<typeof useNodeBranches>>
/** 새 모양(갈래가 있는) 분기 노드의 갈래 편집기. */
export type NodeBranchList = Extract<NodeBranches, { kind: 'branches' }>

import type { NodeCatalogEntry, NodeCatalogInputField } from '@/types/nodeCatalog'
import type { NodeFieldName, NodeOptionNames } from '@/types/nodeOptions'
import type { WorkflowNodeDto } from '@/types/workflowList'
import { isPlainObject } from '@/utils/workflow/isPlainObject'
import { isDynamicFieldsField, readDynamicFieldValues } from '@/utils/workflow/nodeDynamicFields'
import { deleteAtPath, getAtPath, setAtPath } from '@/utils/workflow/objectPath'

const getNamesPath = (field: NodeCatalogInputField) => {
	const parent = field.path.split('.').slice(0, -1).join('.')
	return `${parent}._names`
}

/** 칸의 표시 이름(`{칸 path의 부모}._names.{key}`)을 지우고, 남은 이름이 없으면 `_names`도 지운다. */
const removeFieldName = (node: WorkflowNodeDto, field: NodeCatalogInputField) => {
	const namesPath = getNamesPath(field)
	const next = deleteAtPath(node, `${namesPath}.${field.key}`)
	const names = getAtPath(next, namesPath)
	return names && typeof names === 'object' && Object.keys(names).length === 0 ? deleteAtPath(next, namesPath) : next
}

const readOptionNames = (value: unknown): NodeOptionNames | undefined => {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
	const entries = Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
	return entries.length > 0 ? Object.fromEntries(entries) : undefined
}

/**
 * 설정 폼 칸에 저장된 표시 이름. 직접 입력·참조식 값에는 없다.
 * 목록 칸은 id별 이름 객체, 동적 칸은 안쪽 key별 칸 이름 객체(문자열 이름만), 그 밖의 칸은 문자열이다. 모양이 맞지 않으면 undefined다.
 */
export const getFieldName = (node: WorkflowNodeDto, field: NodeCatalogInputField): NodeFieldName | undefined => {
	const name = getAtPath(node, `${getNamesPath(field)}.${field.key}`)
	if (field.list || isDynamicFieldsField(field)) return readOptionNames(name)
	return typeof name === 'string' ? name : undefined
}

/**
 * 칸 값을 바꾼 새 노드를 돌려준다. `value`가 `undefined`면 키를 지운다(비움).
 * `name`은 드롭다운에서 고른 항목의 표시 이름이며 `_names`에 저장한다(목록 칸은 id별 이름 객체). 직접 입력한 값에는 넘기지 않는다.
 * 이전 표시 이름과, `optionsInputs`·`fieldsInputs`로 이 칸에 연쇄된 자식 칸의 값·표시 이름도 함께 지운다.
 * 값이 그대로면(드롭다운에서 지금 항목을 다시 고름) 자식 칸은 두고 표시 이름만 바꾼다. 비교는 원시값 기준이라 목록 값은 늘 바뀐 것으로 본다.
 * 폼에 없는 config 키는 그대로 둔다.
 */
export const updateNodeField = (
	node: WorkflowNodeDto,
	entry: NodeCatalogEntry,
	field: NodeCatalogInputField,
	value: unknown,
	name?: NodeFieldName
): WorkflowNodeDto => {
	const isUnchanged = Object.is(getAtPath(node, field.path), value)
	let next = value === undefined ? deleteAtPath(node, field.path) : setAtPath(node, field.path, value)
	next = removeFieldName(next, field)
	if (value !== undefined && name !== undefined) next = setAtPath(next, `${getNamesPath(field)}.${field.key}`, name)
	if (isUnchanged) return next
	for (const child of entry.inputFields) {
		// 동적 칸 key(열 문자·속성 ID)는 다른 시트·DB에선 다른 칸을 가리켜 부모가 바뀌면 함께 비운다(2026-11-30 사용자 결정).
		if (!child.optionsInputs?.includes(field.key) && !child.fieldsInputs?.includes(field.key)) continue
		next = removeFieldName(deleteAtPath(next, child.path), child)
	}
	return next
}

// 서버가 준 임의 key(`__proto__` 포함)도 일반 속성으로 다루도록 대입 대신 entries로 새 객체를 만든다.
const replaceEntry = (source: Record<string, unknown>, key: string, value: unknown) =>
	Object.fromEntries([
		...Object.entries(source).filter(([itemKey]) => itemKey !== key),
		...(value === undefined ? [] : [[key, value] as const]),
	])

/**
 * 동적 칸(`fieldsSource`) 안쪽 key 하나의 값을 바꾼 새 노드를 돌려준다. `value`가 `undefined`면 그 key를 지운다.
 * 값을 넣으면 `_names.<칸 key>.<안쪽 key>`에 `title`(응답 칸 이름)을 두고, 지우면 그 이름도 지운다.
 * 남은 key가 없으면 dict 칸과 그 이름 객체를 지운다. 안쪽 칸에는 `_names`를 만들지 않는다(실행이 안쪽 키를 값으로 읽는다).
 */
export const updateDynamicFieldValue = (
	node: WorkflowNodeDto,
	field: NodeCatalogInputField,
	key: string,
	value: unknown,
	title?: string
): WorkflowNodeDto => {
	const values = replaceEntry(readDynamicFieldValues(getAtPath(node, field.path)), key, value)
	let next = Object.keys(values).length > 0 ? setAtPath(node, field.path, values) : deleteAtPath(node, field.path)

	const namesPath = `${getNamesPath(field)}.${field.key}`
	const storedNames = getAtPath(next, namesPath)
	const names = replaceEntry(
		isPlainObject(storedNames) ? storedNames : {},
		key,
		value !== undefined && title ? title : undefined
	)
	next = Object.keys(names).length > 0 ? setAtPath(next, namesPath, names) : removeFieldName(next, field)
	return next
}

import type { NodeCatalogEntry, NodeCatalogField, NodeCatalogInputField } from '@/types/nodeCatalog'
import type { WorkflowNodeDto } from '@/types/workflowList'
import { isPlainObject } from '@/utils/workflow/isPlainObject'
import { formatFieldDraft } from '@/utils/workflow/nodeFieldValue'
import { getParentInputsState, type NodeOptionsInputsState } from '@/utils/workflow/nodeOptions'

/** 동적 칸 목록을 부르는 데 필요한 정보. */
export type NodeDynamicFieldsSource = {
	/** `fieldsSource`(`{app}.{resource}`) */
	source: string
	inputsState: NodeOptionsInputsState
}

/** 저장값 중 받은 칸 목록에 없는 안쪽 key. */
export type NodeDynamicFieldOrphan = {
	key: string
	/** 저장된 표시 이름. 없으면 key다. 지우기 버튼 이름에 쓴다. */
	label: string
	/** 행에 보여 줄 `이름: 값`. 이름은 공급원이 정한 칸 이름(Sheets는 이미 열 문자 포함)이라 key를 덧붙이지 않는다. */
	text: string
	value: unknown
}

/** 안쪽 칸 목록을 fields API에서 받는 dict 칸인지. */
export const isDynamicFieldsField = (field: NodeCatalogField) => field.type === 'dict' && Boolean(field.fieldsSource)

/** 동적 칸의 `fieldsInputs` 부모 값을 모은다. 비었거나 참조식인 부모가 있으면 막힌 상태다. */
export const getDynamicFieldsSource = (
	entry: NodeCatalogEntry,
	node: WorkflowNodeDto,
	field: NodeCatalogInputField
): NodeDynamicFieldsSource | undefined =>
	isDynamicFieldsField(field) && field.fieldsSource
		? { source: field.fieldsSource, inputsState: getParentInputsState(entry, node, field.fieldsInputs ?? []) }
		: undefined

/** dict 칸 저장값을 안쪽 key별 값으로 읽는다. 객체가 아니면 빈 객체다. */
export const readDynamicFieldValues = (value: unknown): Record<string, unknown> => (isPlainObject(value) ? value : {})

/**
 * fields API가 준 칸을 설정 칸으로 바꾼다. path는 `<dict 칸 path>.<안쪽 key>`라 서버 검사 오류 위치와 같다.
 * 값을 읽고 쓸 때는 path가 아니라 key로 dict를 다룬다(안쪽 key가 숫자뿐이어도 배열로 만들지 않게).
 */
export const toDynamicInputFields = (parent: NodeCatalogInputField, fields: NodeCatalogField[]): NodeCatalogInputField[] =>
	fields.map(field => ({ ...field, path: `${parent.path}.${field.key}` }))

/** 저장값 중 받은 칸 목록에 없는 key를 저장 순서대로 모은다. 표시 이름은 저장된 `_names`에서 찾는다. */
export const getDynamicFieldOrphans = (
	value: unknown,
	fields: readonly NodeCatalogField[],
	names: Record<string, string> | undefined
): NodeDynamicFieldOrphan[] => {
	const knownKeys = new Set(fields.map(field => field.key))
	return Object.entries(readDynamicFieldValues(value))
		.filter(([key]) => !knownKeys.has(key))
		.map(([key, item]) => {
			// 저장 key는 임의 문자열이라 `constructor`처럼 상속 속성 이름이면 그 값을 이름으로 집지 않게 자체 키만 본다.
			const label = (names && Object.hasOwn(names, key) && names[key]) || key
			return { key, label, text: `${label}: ${formatFieldDraft(item)}`, value: item }
		})
}

/** 부모 칸이 막혀 동적 칸을 부를 수 없을 때 보여 줄 이유. 막히지 않았으면 null이다. */
export const getDynamicFieldsBlockedMessage = (inputsState: NodeOptionsInputsState) => {
	if (inputsState.status !== 'blocked') return null
	return inputsState.reason === 'empty'
		? `'${inputsState.parentTitle}' 칸을 먼저 채우면 칸이 나타나요.`
		: `'${inputsState.parentTitle}' 칸이 참조식이라 칸을 불러올 수 없어요. 실행 때 정해지는 값이라 미리 알 수 없어요.`
}

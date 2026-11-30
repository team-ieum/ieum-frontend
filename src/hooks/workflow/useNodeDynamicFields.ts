import { useQuery } from '@tanstack/react-query'
import { nodeFieldsQueryOptions } from '@/hooks/workflow/queries/nodeFieldsQueryOptions'
import type { NodeCatalogInputField } from '@/types/nodeCatalog'
import type { NodeOptionNames } from '@/types/nodeOptions'
import type { WorkflowValidationErrorDto } from '@/types/workflowValidation'
import { matchValidationErrorsToPaths } from '@/utils/workflow/matchValidationErrorsToPaths'
import {
	getDynamicFieldOrphans,
	getDynamicFieldsBlockedMessage,
	readDynamicFieldValues,
	toDynamicInputFields,
	type NodeDynamicFieldOrphan,
	type NodeDynamicFieldsSource,
} from '@/utils/workflow/nodeDynamicFields'
import { getNodeOptionsErrorNotice, type NodeOptionsErrorNotice } from '@/utils/workflow/nodeOptions'

/**
 * - `blocked`: 부모 칸이 비었거나 참조식이라 부르지 않음
 * - `loading`: 처음 받는 중
 * - `error`: 받은 목록 없이 실패함
 * - `ready`: 받은 목록이 있음(다시 받다 실패해도 이전 목록을 쓴다)
 */
type NodeDynamicFieldsStatus = 'blocked' | 'loading' | 'error' | 'ready'

type NodeDynamicFieldItem = {
	field: NodeCatalogInputField
	value: unknown
	validationErrors?: WorkflowValidationErrorDto[]
}

type UseNodeDynamicFieldsOptions = {
	/** 동적 칸(`fieldsSource`가 있는 dict 칸) */
	field: NodeCatalogInputField
	dynamicFields: NodeDynamicFieldsSource
	value: unknown
	/** 저장된 안쪽 key별 칸 이름(`_names.<칸 key>`) */
	names?: NodeOptionNames
	/** 이 칸과 그 아래 경로에 붙은 서버 검사 오류 */
	validationErrors: WorkflowValidationErrorDto[]
}

type UseNodeDynamicFieldsResult = {
	status: NodeDynamicFieldsStatus
	blockedMessage: string | null
	/** 조회 오류 안내. 이전 목록이 있는 다시 받기 실패에도 있다. */
	errorNotice: NodeOptionsErrorNotice | null
	fields: NodeDynamicFieldItem[]
	/** 받은 목록에 없는 저장값. 목록이 없으면(`ready`가 아니면) 받는 중이 아닐 때 저장값 전부다. */
	orphans: NodeDynamicFieldOrphan[]
	/** 안쪽 칸에 붙지 않은 검사 오류(칸 전체 오류, 목록에 없는 key의 오류) */
	groupValidationErrors: WorkflowValidationErrorDto[]
	isRefreshing: boolean
	refresh: () => void
}

/**
 * 동적 칸의 안쪽 칸 목록을 fields API로 받아 안쪽 칸별 값·검사 오류를 묶는다.
 * 부모 칸(`fieldsInputs`)이 준비됐을 때만 부르고, 부모 값이 바뀌면 다른 query key로 다시 받는다.
 */
export const useNodeDynamicFields = ({
	field,
	dynamicFields,
	value,
	names,
	validationErrors,
}: UseNodeDynamicFieldsOptions): UseNodeDynamicFieldsResult => {
	const { inputsState } = dynamicFields
	const isReady = inputsState.status === 'ready'
	const query = useQuery({
		...nodeFieldsQueryOptions(dynamicFields.source, isReady ? inputsState.inputs : {}),
		enabled: isReady,
	})

	const status: NodeDynamicFieldsStatus = !isReady ? 'blocked' : query.data ? 'ready' : query.isError ? 'error' : 'loading'
	const values = readDynamicFieldValues(value)
	const innerFields = status === 'ready' && query.data ? toDynamicInputFields(field, query.data) : []
	const matched = matchValidationErrorsToPaths(
		validationErrors,
		innerFields.map(item => item.path)
	)

	return {
		status,
		blockedMessage: getDynamicFieldsBlockedMessage(inputsState),
		errorNotice: isReady && query.isError ? getNodeOptionsErrorNotice(query.error, dynamicFields.source) : null,
		fields: innerFields.map(item => ({
			field: item,
			value: Object.hasOwn(values, item.key) ? values[item.key] : undefined,
			validationErrors: matched.byPath.get(item.path),
		})),
		orphans: status === 'loading' ? [] : getDynamicFieldOrphans(value, innerFields, names),
		groupValidationErrors: matched.unmatched,
		isRefreshing: query.isRefetching,
		// refetch는 enabled를 무시해 막힌 상태에서 부르면 부모 값 없이 요청한다.
		refresh: () => {
			if (isReady) void query.refetch()
		},
	}
}

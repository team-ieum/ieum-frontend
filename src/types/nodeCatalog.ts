import type { ApiResponse } from '@/types/api'
import type { WorkflowNodeKind } from '@/types/workflowCommon'

export type NodeCatalogKind = 'trigger' | 'action' | 'search'

/** 팔레트를 연 목적. `all`은 노드 추가 버튼, `trigger`는 빈 캔버스 시작 카드, `next`는 노드 뒤 + 버튼이다. */
export type NodePaletteMode = 'all' | 'trigger' | 'next'

type NodeCatalogFieldType =
	| 'string'
	| 'text'
	| 'integer'
	| 'number'
	| 'boolean'
	| 'datetime'
	| 'cron'
	| 'json'
	| 'dict'
	| 'object'

export type NodeCatalogChoice = {
	id: string
	name: string
}

/** 카탈로그 칸 정의. `required`·`ref`·`list`·`dynamic`은 기본값(false·true·false·false)이면 응답에서 빠진다. */
export type NodeCatalogField = {
	key: string
	title: string
	type: NodeCatalogFieldType
	description?: string
	required?: boolean
	ref?: boolean
	list?: boolean
	dynamic?: boolean
	/** placeholder로만 쓰고 저장하지 않는다. */
	default?: unknown
	choices?: NodeCatalogChoice[]
	/** `{app}.{resource}` 형식의 options 공급원. */
	optionsSource?: string
	optionsInputs?: string[]
	/**
	 * `type: dict` 칸의 안쪽 칸 목록을 주는 공급원(`{app}.{resource}`).
	 * 목록은 fields API(`/integrations/{app}/fields/{resource}`)에서 받고, 응답 칸도 이 타입과 같은 모양이다.
	 */
	fieldsSource?: string
	/** fields API 요청에 실을 같은 항목의 칸 key. 규칙은 `optionsInputs`와 같다. */
	fieldsInputs?: string[]
	children?: NodeCatalogField[]
}

export type NodeCatalogInputField = NodeCatalogField & {
	/** 노드에서 값을 읽고 쓸 경로(예: `config.channel`). */
	path: string
}

export type NodeCatalogEntry = {
	/** 노드 `event`로 저장하는 불투명 키. 형식을 파싱하지 않는다. */
	id: string
	kind: NodeCatalogKind
	provider: string
	app: string
	appTitle: string
	toolKey?: string
	nodeType: WorkflowNodeKind
	title: string
	description?: string
	/** 새 노드 뼈대. 새 노드의 config는 이 값을 복사해 만든다. */
	fixed: {
		type: WorkflowNodeKind
		event: string
		config: Record<string, unknown>
	}
	inputFields: NodeCatalogInputField[]
	outputFields: NodeCatalogField[]
	outputDynamic?: boolean
	outputsFrom?: string
}

export type NodeCatalogResponse = ApiResponse<{ entries: NodeCatalogEntry[] }>

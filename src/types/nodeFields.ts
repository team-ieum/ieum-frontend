import type { ApiResponse } from '@/types/api'
import type { NodeCatalogField } from '@/types/nodeCatalog'

export type NodeFieldsRequest = {
	/** 카탈로그 칸의 `fieldsSource`(`{app}.{resource}`). */
	source: string
	/** `fieldsInputs` key별 같은 노드의 칸 값. */
	inputs: Record<string, string>
}

/** 동적 칸 목록. 칸은 카탈로그 칸과 같은 모양이고 페이지 넘김은 없다. */
type NodeFieldsDto = {
	fields: NodeCatalogField[]
}

export type NodeFieldsResponse = ApiResponse<NodeFieldsDto>

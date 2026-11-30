import { api } from '@/utils/AxiosInstance'
import type { NodeFieldsRequest, NodeFieldsResponse } from '@/types/nodeFields'

/** 동적 칸(`fieldsSource`) 목록을 받는다. `source`는 첫 `.`에서 app과 resource로 나눈다. */
export const getNodeFields = async ({ source, inputs }: NodeFieldsRequest): Promise<NodeFieldsResponse> => {
	const dotIndex = source.indexOf('.')
	const app = source.slice(0, dotIndex)
	const resource = source.slice(dotIndex + 1)
	const response = await api.get(`/api/v1/integrations/${encodeURIComponent(app)}/fields/${encodeURIComponent(resource)}`, {
		params: inputs,
	})
	return response.data
}

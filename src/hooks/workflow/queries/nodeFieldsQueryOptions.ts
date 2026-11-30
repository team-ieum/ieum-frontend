import { queryOptions } from '@tanstack/react-query'
import { getNodeFields } from '@/api/nodeFields'
import { QUERY_STALE_TIME_MS } from '@/constants/queryCache'
import { queryKeys } from '@/constants/queryKeys'
import { isRetryableNodeOptionsError } from '@/utils/workflow/nodeOptions'

const MAX_RETRY_COUNT = 3

export const nodeFieldsQueryOptions = (source: string, inputs: Record<string, string>) =>
	queryOptions({
		queryKey: queryKeys.nodeFields.list(source, inputs),
		queryFn: () => getNodeFields({ source, inputs }),
		select: response => response.data.fields,
		staleTime: QUERY_STALE_TIME_MS.nodeFields,
		// options와 같은 오류 code를 쓴다. 연동 필요 같은 안내가 재시도 backoff 동안 skeleton에 가려지지 않게 한다.
		retry: (failureCount, error) => isRetryableNodeOptionsError(error) && failureCount < MAX_RETRY_COUNT,
	})

import type { WorkflowEdgeType } from '@/types/workflow'
import type { BranchHandle } from '@/types/workflowBranch'

/** 분기 노드에서 나간 엣지를 캔버스에 그릴 모양. */
type BranchEdgeView = {
	/** 엣지를 붙일 출력 핸들 id. 맞는 핸들이 없으면 `null`이고 ReactFlow가 첫 핸들에 붙인다. */
	sourceHandle: string | null
	label: string
	/** `conditionType`이 어느 핸들에도 맞지 않아 서버가 실행하지 않는 엣지인지. */
	isUnmatched: boolean
}

const UNMATCHED_LABEL = '갈래 없음 · 실행 안 됨'

/**
 * 분기 노드 엣지의 핸들·라벨. `conditionType`과 같은 id의 핸들이 있으면 그 핸들 이름을 라벨로 쓴다.
 * 비었거나(갈래 기능 전 FE가 null로 저장) 지운 갈래를 가리키면 실행되지 않는 엣지로 알린다.
 */
export const getBranchEdgeView = (conditionType: string | null | undefined, handles: readonly BranchHandle[]): BranchEdgeView => {
	const handle = conditionType ? handles.find(item => item.id === conditionType) : undefined
	return handle
		? { sourceHandle: handle.id, label: handle.label, isUnmatched: false }
		: { sourceHandle: null, label: UNMATCHED_LABEL, isUnmatched: true }
}

/**
 * 분기 노드 뒤에 '다음 노드 추가'로 붙일 때 이을 핸들 id. 아직 엣지가 없는 첫 핸들을 고르고, 모두 이어져 있으면 첫 핸들이다.
 * 핸들이 없으면(`otherwise: stop`에 갈래 0개) `undefined`다.
 */
export const pickNextBranchHandle = (
	nodeId: string,
	handles: readonly BranchHandle[],
	edges: readonly WorkflowEdgeType[]
): string | undefined => {
	const used = new Set(edges.filter(edge => edge.source === nodeId).map(edge => edge.data?.conditionType))
	return (handles.find(handle => !used.has(handle.id)) ?? handles[0])?.id
}

/**
 * `nodeId`에서 나간 엣지에 핸들 옮김 표를 적용한다. 표의 값이 `null`이면 그 엣지를 지운다.
 * 표에 없는 `conditionType`의 엣지와 다른 노드의 엣지는 그대로 둔다.
 */
export const applyBranchHandleRemap = (
	edges: WorkflowEdgeType[],
	nodeId: string,
	remap: ReadonlyMap<string, string | null>
): WorkflowEdgeType[] =>
	edges.flatMap(edge => {
		const conditionType = edge.data?.conditionType
		if (edge.source !== nodeId || !conditionType || !remap.has(conditionType)) return [edge]
		const next = remap.get(conditionType)
		return next ? [{ ...edge, sourceHandle: next, data: { ...edge.data, conditionType: next } }] : []
	})

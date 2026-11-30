import { useMemo } from 'react'
import type { WorkflowEdgeType, WorkflowNodeType } from '@/types/workflow'
import type { BranchHandle } from '@/types/workflowBranch'
import { getBranchEdgeView, pickNextBranchHandle } from '@/utils/workflow/branchEdges'

type UseBranchCanvasEdgesOptions = {
	/** 편집 문서에서 다시 계산한 표시용 노드. 캔버스 노드 data는 마운트 때 값이라 갈래를 바꾼 뒤의 핸들은 이쪽에 있다. */
	nodes: WorkflowNodeType[]
	/** 캔버스가 들고 있는 연결 목록 */
	edges: WorkflowEdgeType[]
}

/**
 * 캔버스 연결에 분기 노드 출력 핸들·갈래 라벨을 입히고, 분기 노드 뒤에 다음 노드를 붙일 때 이을 핸들을 고른다.
 * 엣지의 SSOT는 `data.conditionType`이고, 핸들(`sourceHandle`)과 라벨은 여기서 매번 다시 계산한다.
 */
export const useBranchCanvasEdges = ({ nodes, edges }: UseBranchCanvasEdgesOptions) => {
	// 페이지의 displayEdges 메모와 ReactFlow edges prop이 반환 배열의 참조에 기대므로 직접 메모한다.
	// React Compiler(infer 모드)는 다른 훅·JSX를 쓰지 않는 이 훅을 컴파일하지 않아, 메모가 없으면 노드를 끌 때마다 모든 엣지를 다시 그린다.
	const handlesByNodeId = useMemo(() => {
		const map = new Map<string, BranchHandle[]>()
		nodes.forEach(node => {
			if (node.data.branchHandles) map.set(node.id, node.data.branchHandles)
		})
		return map
	}, [nodes])

	const branchEdges = useMemo(
		() =>
			edges.map(edge => {
				const handles = handlesByNodeId.get(edge.source)
				if (!handles) return { ...edge, data: { ...edge.data, label: undefined, isUnmatchedBranch: undefined } }
				// 맞는 핸들이 없는 분기 노드 엣지는 서버가 실행하지 않아 경고로 알린다.
				const view = getBranchEdgeView(edge.data?.conditionType, handles)
				return {
					...edge,
					sourceHandle: view.sourceHandle,
					data: { ...edge.data, label: view.label, isUnmatchedBranch: view.isUnmatched },
				}
			}),
		[edges, handlesByNodeId]
	)

	return {
		edges: branchEdges,
		/**
		 * `nodeId` 뒤에 붙일 노드를 이을 출력 핸들 id. 분기 노드가 아니면 `undefined`(기본 출력),
		 * 이을 핸들이 없는 분기 노드(갈래 0개에 멈추기)면 `null`(연결하지 않음)이다.
		 */
		pickNextSourceHandle: (nodeId: string): string | null | undefined => {
			const handles = handlesByNodeId.get(nodeId)
			return handles ? (pickNextBranchHandle(nodeId, handles, edges) ?? null) : undefined
		},
	}
}

import { useCallback, useEffect, useState } from 'react'
import type { WorkflowEdgeType } from '@/types/workflow'
import type { RemapBranchEdges } from '@/types/workflowBranch'
import type { WorkflowNodeDto } from '@/types/workflowList'
import { getBranchHandleRemap } from '@/utils/workflow/branchNode'
import { normalizeWorkflowCanvasDocument, toWorkflowEdgeDtos } from '@/utils/workflow/mapWorkflowCanvas'
import {
	inspectWorkflowDraft,
	isSameWorkflowDraft,
	removeLegacyWorkflowDrafts,
	removeWorkflowDraft,
	type WorkflowDraftData,
	writeWorkflowDraft,
} from '@/utils/workflow/workflowDraftStorage'

type WorkflowEditorSession = {
	key: string
	document: WorkflowDraftData
	serverDocument: WorkflowDraftData
	isDraftPersisted: boolean
	canvasRevision: number
	staleDraftWorkflowId: string | null
}

type UseWorkflowEditorViewModelOptions = {
	workflowId?: string
	workflowVersion?: number
	serverDocument: WorkflowDraftData | null
}

export const useWorkflowEditorViewModel = ({
	workflowId,
	workflowVersion,
	serverDocument,
}: UseWorkflowEditorViewModelOptions) => {
	const [editorSession, setEditorSession] = useState<WorkflowEditorSession | null>(null)

	// 키가 바뀌어 더는 읽지 않는 이전 버전 초안이 저장 용량을 차지하지 않게 편집 화면 진입 시 정리한다.
	useEffect(() => {
		removeLegacyWorkflowDrafts()
	}, [])
	const editorKey = workflowId && workflowVersion !== undefined ? `${workflowId}:${workflowVersion}` : ''

	if (workflowId && workflowVersion !== undefined && serverDocument && editorSession?.key !== editorKey) {
		const { draft, shouldRemove } = inspectWorkflowDraft(workflowId, workflowVersion)
		const draftDocument = draft ? { title: draft.title, nodes: draft.nodes, edges: draft.edges } : null
		const hasDraftChanges = Boolean(draftDocument && !isSameWorkflowDraft(draftDocument, serverDocument))
		setEditorSession({
			key: editorKey,
			document: hasDraftChanges && draftDocument ? draftDocument : serverDocument,
			serverDocument,
			isDraftPersisted: hasDraftChanges,
			canvasRevision: 0,
			staleDraftWorkflowId: shouldRemove || (draftDocument && !hasDraftChanges) ? workflowId : null,
		})
	} else if (
		serverDocument &&
		editorSession?.key === editorKey &&
		!isSameWorkflowDraft(editorSession.serverDocument, serverDocument)
	) {
		const hasLocalChanges = !isSameWorkflowDraft(editorSession.document, editorSession.serverDocument)
		setEditorSession({
			...editorSession,
			document: hasLocalChanges ? editorSession.document : serverDocument,
			serverDocument,
			canvasRevision: hasLocalChanges ? editorSession.canvasRevision : editorSession.canvasRevision + 1,
		})
	}

	const editorSessionKey = editorSession?.key
	const staleDraftWorkflowId = editorSession?.staleDraftWorkflowId
	useEffect(() => {
		if (!editorSessionKey || !staleDraftWorkflowId) return
		removeWorkflowDraft(staleDraftWorkflowId)
		const clearDraftId = window.setTimeout(() => {
			setEditorSession(current =>
				current?.key === editorSessionKey && current.staleDraftWorkflowId === staleDraftWorkflowId
					? { ...current, staleDraftWorkflowId: null }
					: current
			)
		}, 0)
		return () => window.clearTimeout(clearDraftId)
	}, [editorSessionKey, staleDraftWorkflowId])

	const document = editorSession?.key === editorKey ? editorSession.document : serverDocument
	const hasUnsavedChanges = Boolean(document && serverDocument && !isSameWorkflowDraft(document, serverDocument))

	const commitDocument = useCallback(
		(nextDocument: WorkflowDraftData, remountCanvas = false) => {
			if (!workflowId || workflowVersion === undefined || !serverDocument) return
			const dirty = !isSameWorkflowDraft(nextDocument, serverDocument)
			const isDraftPersisted = dirty
				? writeWorkflowDraft(workflowId, workflowVersion, nextDocument)
				: (removeWorkflowDraft(workflowId), false)

			setEditorSession(current => {
				if (!current || current.key !== editorKey) return current
				return {
					...current,
					document: nextDocument,
					isDraftPersisted,
					canvasRevision: remountCanvas ? current.canvasRevision + 1 : current.canvasRevision,
				}
			})
		},
		[editorKey, serverDocument, workflowId, workflowVersion]
	)

	const handleTitleChange = useCallback(
		(title: string) => {
			if (!document) return
			commitDocument({ ...document, title })
		},
		[commitDocument, document]
	)

	const handleNodePositionCommit = useCallback(
		(nodeId: string, position: { x: number; y: number }) => {
			if (!document) return
			commitDocument({
				...document,
				nodes: document.nodes.map(node => (node.id === nodeId ? { ...node, position } : node)),
			})
		},
		[commitDocument, document]
	)

	// 노드와 함께 만든 연결은 같은 커밋에 실어야 앞선 커밋이 이 렌더의 document를 덮어쓰며 노드를 잃지 않는다.
	const handleNodeAdd = useCallback(
		(node: WorkflowNodeDto, edges?: WorkflowEdgeType[]) => {
			if (!document) return
			commitDocument({
				...document,
				nodes: [...document.nodes, node],
				edges: edges ? toWorkflowEdgeDtos(edges) : document.edges,
			})
		},
		[commitDocument, document]
	)

	// 설정 폼 입력은 노드를 통째로 바꾸지만 캔버스는 다시 마운트하지 않아 입력 중인 칸의 포커스를 지킨다.
	// 분기 노드 출력 핸들이 바뀌면(갈래 삭제, 멈추기, 갈래 방식으로 바꾸기) 캔버스 연결을 `remapCanvasEdges`로 옮기고,
	// 캔버스가 돌려준 최신 연결 목록을 노드와 같은 커밋에 싣는다. 따로 커밋하면 뒤 커밋이 앞 커밋을 덮어쓴다.
	const handleNodeUpdate = useCallback(
		(nextNode: WorkflowNodeDto, remapCanvasEdges?: RemapBranchEdges) => {
			if (!document) return
			const previous = document.nodes.find(node => node.id === nextNode.id)
			const remap = previous ? getBranchHandleRemap(previous, nextNode) : undefined
			const edges = remap?.size && remapCanvasEdges ? remapCanvasEdges(nextNode.id, remap) : undefined
			commitDocument({
				...document,
				nodes: document.nodes.map(node => (node.id === nextNode.id ? nextNode : node)),
				edges: edges ? toWorkflowEdgeDtos(edges) : document.edges,
			})
		},
		[commitDocument, document]
	)

	const handleEdgesCommit = useCallback(
		(edges: WorkflowEdgeType[]) => {
			if (!document) return
			commitDocument({ ...document, edges: toWorkflowEdgeDtos(edges) })
		},
		[commitDocument, document]
	)

	// 같은 삭제 이벤트에서 먼저 커밋된 연결 삭제가 이 렌더의 document에는 아직 없어, 연결은 캔버스가 넘긴 최신 목록으로 덮어쓴다.
	const handleNodesRemove = useCallback(
		(nodeIds: string[], edges: WorkflowEdgeType[]) => {
			if (!document) return
			const removedNodeIds = new Set(nodeIds)
			commitDocument({
				...document,
				nodes: document.nodes.filter(node => !removedNodeIds.has(node.id)),
				edges: toWorkflowEdgeDtos(edges),
			})
		},
		[commitDocument, document]
	)

	const handleCanvasUpdate = useCallback(
		(rawNodes: unknown[], rawEdges: unknown[]) => {
			if (!document) return
			const previousPositions = new Map(document.nodes.map(node => [node.id, node.position]))
			const normalized = normalizeWorkflowCanvasDocument(rawNodes, rawEdges)
			const nodes = normalized.nodes.map(node => {
				const position = previousPositions.get(node.id)
				return position ? { ...node, position } : node
			})
			commitDocument({ ...document, nodes, edges: normalized.edges }, true)
		},
		[commitDocument, document]
	)

	return {
		document,
		hasUnsavedChanges,
		isDraftPersisted: Boolean(hasUnsavedChanges && editorSession?.isDraftPersisted),
		canvasKey: editorSession?.key === editorKey ? `${editorSession.key}:${editorSession.canvasRevision}` : null,
		handleTitleChange,
		handleNodePositionCommit,
		handleNodeAdd,
		handleNodeUpdate,
		handleEdgesCommit,
		handleNodesRemove,
		handleCanvasUpdate,
	}
}

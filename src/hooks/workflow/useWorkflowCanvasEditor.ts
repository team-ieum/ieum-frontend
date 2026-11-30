import {
	addEdge,
	applyEdgeChanges,
	applyNodeChanges,
	reconnectEdge,
	type Connection,
	type EdgeChange,
	type NodeChange,
	type OnBeforeDelete,
	type OnConnect,
	type OnNodeDrag,
	type OnReconnect,
	type ReactFlowInstance,
	useEdgesState,
	useNodesState,
} from '@xyflow/react'
import { useReducedMotion } from 'framer-motion'
import { useCallback, useEffect, useRef, type MouseEvent as ReactMouseEvent } from 'react'
import type { NodeCatalogEntry } from '@/types/nodeCatalog'
import type { WorkflowEdgeType, WorkflowNodeType } from '@/types/workflow'
import type { WorkflowNodeDto } from '@/types/workflowList'
import { applyBranchHandleRemap } from '@/utils/workflow/branchEdges'
import { createWorkflowCanvasEdge, toWorkflowCanvasNodes } from '@/utils/workflow/mapWorkflowCanvas'
import { createWorkflowNodeFromCatalogEntry } from '@/utils/workflow/nodeCatalog'
import { getNodeRect, placeNewNode, placeNextNode } from '@/utils/workflow/placeNewNode'
import { isWorkflowConnectionValid } from '@/utils/workflow/workflowConnection'

// 노드 배치·삭제에는 좌표 변환, 화면 이동, 요소 삭제만 쓰므로, 표시용 노드 타입이 다른 ReactFlow 인스턴스도 받을 수 있게 필요한 메서드만 요구한다.
type CanvasFlowControls = Pick<ReactFlowInstance, 'screenToFlowPosition' | 'setCenter' | 'getZoom' | 'deleteElements'>

// ReactFlow는 삭제 키를 문서 전체에서 듣고 입력칸(input·select·textarea·contenteditable)과 `.nokey` 안(설정 패널)만 거른다.
// 노드·연결은 선택된 채 남으므로, 그 밖의 캔버스 밖 버튼(채팅, 툴바, 팔레트, 전역 모달)에 포커스가 있을 때 Backspace로 지워지지 않게 한다.
const isFocusOutsideCanvas = (canvas: HTMLElement | null) => {
	const active = document.activeElement
	if (!canvas || !(active instanceof HTMLElement) || active === document.body) return false
	return !canvas.contains(active)
}

/**
 * 캔버스에서 새로 이은 엣지. 분기 노드 출력 핸들(conditionType)은 `sourceHandle`에도 넣는다.
 * ReactFlow `addEdge`는 source·target·핸들이 같으면 같은 연결로 보고 버리므로, 없으면 같은 두 노드를 다른 갈래로 잇는 연결이 사라진다.
 * id는 끝점과 무관하게 새로 만든다. 재연결은 id를 지키므로, 끝점으로 만들면 옮긴 엣지와 다시 그린 엣지의 id가 겹쳐 하나가 그려지지 않는다.
 */
const createManualEdge = (source: string, target: string, conditionType: string | null): WorkflowEdgeType => {
	const edge = createWorkflowCanvasEdge({ source, target, conditionType }, `manual-${crypto.randomUUID()}`)
	return conditionType ? { ...edge, sourceHandle: conditionType } : edge
}

/**
 * 재연결한 엣지가 가질 conditionType. 연결 검사와 저장이 같은 값을 써야 같은 조건의 연결이 겹치지 않는다.
 * 분기 노드 출력 핸들에서 오면 그 핸들 id다. 핸들 id가 없으면(분기 밖 노드이거나, 지운 갈래를 가리켜 표시 단계가 핸들을 비운 엣지의
 * 도착 끝을 옮김) 출발 노드가 그대로일 때 원래 값을 지키고, 다른 노드로 옮기면 비운다.
 */
const resolveReconnectConditionType = (
	edge: WorkflowEdgeType | undefined,
	connection: Pick<Connection, 'source'> & Partial<Pick<Connection, 'sourceHandle'>>
) => connection.sourceHandle ?? (edge && connection.source === edge.source ? (edge.data?.conditionType ?? null) : null)

type UseWorkflowCanvasEditorOptions = {
	initialNodes: WorkflowNodeType[]
	initialEdges: WorkflowEdgeType[]
	onNodePositionCommit: (nodeId: string, position: { x: number; y: number }) => void
	onEdgesCommit: (edges: WorkflowEdgeType[]) => void
	/**
	 * 캔버스에서 새로 만든 노드를 편집 문서에 반영한다. 연결도 함께 만들었으면 `edges`에 캔버스의 최신 연결 목록을 넘긴다.
	 * 노드와 연결을 따로 커밋하면 두 번째 커밋이 같은 렌더의 문서를 다시 써 방금 넣은 노드를 잃으므로 한 번에 받는다.
	 */
	onNodeAdd: (node: WorkflowNodeDto, edges?: WorkflowEdgeType[]) => void
	/**
	 * 캔버스에서 지운 노드를 편집 문서에 반영한다. `edges`는 지운 노드에 닿은 연결을 뺀 캔버스의 최신 연결 목록이다.
	 * ReactFlow는 같은 삭제 이벤트에서 연결 remove를 먼저 보내 `onEdgesCommit`이 이미 불렸을 수 있으므로,
	 * 받는 쪽은 이전 렌더의 연결 목록이 아니라 이 `edges`로 문서를 덮어써야 앞선 연결 삭제를 잃지 않는다.
	 */
	onNodesRemove: (nodeIds: string[], edges: WorkflowEdgeType[]) => void
	/** 노드를 지우기 전에 사용자에게 묻는다. true로 끝나야 지운다. 연결만 지울 때는 부르지 않는다. */
	confirmNodesDelete: (nodes: WorkflowNodeType[]) => Promise<boolean>
}

export const useWorkflowCanvasEditor = ({
	initialNodes,
	initialEdges,
	onNodePositionCommit,
	onEdgesCommit,
	onNodeAdd,
	onNodesRemove,
	confirmNodesDelete,
}: UseWorkflowCanvasEditorOptions) => {
	const [nodes, setNodes] = useNodesState<WorkflowNodeType>(initialNodes)
	const [edges, setEdges] = useEdgesState<WorkflowEdgeType>(initialEdges)
	const nodesRef = useRef(nodes)
	const edgesRef = useRef(edges)
	const reconnectingEdgeIdRef = useRef<string | null>(null)

	const onNodesChange = useCallback(
		(changes: NodeChange<WorkflowNodeType>[]) => {
			const nextNodes = applyNodeChanges(changes, nodesRef.current)
			nodesRef.current = nextNodes
			setNodes(nextNodes)

			const removedNodeIds = new Set(changes.flatMap(change => (change.type === 'remove' ? [change.id] : [])))
			if (removedNodeIds.size === 0) return
			// 연결 remove 없이 노드만 지워지는 경로에서도 문서에 끊긴 연결이 남지 않게 한 번 더 거른다.
			const nextEdges = edgesRef.current.filter(
				edge => !removedNodeIds.has(edge.source) && !removedNodeIds.has(edge.target)
			)
			if (nextEdges.length !== edgesRef.current.length) {
				edgesRef.current = nextEdges
				setEdges(nextEdges)
			}
			onNodesRemove([...removedNodeIds], nextEdges)
		},
		[onNodesRemove, setEdges, setNodes]
	)

	const commitEdges = useCallback(
		(nextEdges: WorkflowEdgeType[]) => {
			edgesRef.current = nextEdges
			setEdges(nextEdges)
			onEdgesCommit(nextEdges)
		},
		[onEdgesCommit, setEdges]
	)

	const onEdgesChange = useCallback(
		(changes: EdgeChange<WorkflowEdgeType>[]) => {
			const nextEdges = applyEdgeChanges(changes, edgesRef.current)
			edgesRef.current = nextEdges
			setEdges(nextEdges)
			if (changes.some(change => change.type === 'remove')) onEdgesCommit(nextEdges)
		},
		[onEdgesCommit, setEdges]
	)

	const isValidConnection = useCallback((connection: Connection | WorkflowEdgeType) => {
		const reconnectingEdgeId = reconnectingEdgeIdRef.current
		if (!reconnectingEdgeId) return isWorkflowConnectionValid(connection, nodesRef.current, edgesRef.current)
		// 재연결 중이면 저장할 때와 같은 conditionType으로 겹침을 검사한다.
		const edge = edgesRef.current.find(item => item.id === reconnectingEdgeId)
		const candidate = { ...connection, sourceHandle: resolveReconnectConditionType(edge, connection) }
		return isWorkflowConnectionValid(candidate, nodesRef.current, edgesRef.current, reconnectingEdgeId)
	}, [])

	// 분기 노드의 출력 핸들 id가 곧 엣지 conditionType이다. 핸들이 하나뿐인 노드는 id가 없어 null이 된다.
	const onConnect = useCallback<OnConnect>(
		connection => {
			if (!isWorkflowConnectionValid(connection, nodesRef.current, edgesRef.current)) return
			const conditionType = connection.sourceHandle ?? null
			const edge = createManualEdge(connection.source, connection.target, conditionType)
			commitEdges(addEdge(edge, edgesRef.current))
		},
		[commitEdges]
	)

	const onReconnect = useCallback<OnReconnect<WorkflowEdgeType>>(
		(edge, connection) => {
			// 핸들은 표시 단계가 conditionType으로 다시 정하므로, 옮긴 엣지의 conditionType만 맞춘다.
			const conditionType = resolveReconnectConditionType(edge, connection)
			const candidate = { ...connection, sourceHandle: conditionType }
			if (!isWorkflowConnectionValid(candidate, nodesRef.current, edgesRef.current, edge.id)) return
			const nextEdges = reconnectEdge(edge, connection, edgesRef.current, { shouldReplaceId: false }).map(item =>
				item.id === edge.id ? { ...item, data: { ...item.data, conditionType } } : item
			)
			commitEdges(nextEdges)
		},
		[commitEdges]
	)

	const onReconnectStart = useCallback((_event: ReactMouseEvent, edge: WorkflowEdgeType) => {
		reconnectingEdgeIdRef.current = edge.id
	}, [])

	const onReconnectEnd = useCallback(() => {
		reconnectingEdgeIdRef.current = null
	}, [])

	const onNodeDragStop = useCallback<OnNodeDrag<WorkflowNodeType>>(
		(_event, node) => onNodePositionCommit(node.id, node.position),
		[onNodePositionCommit]
	)

	const flowRef = useRef<CanvasFlowControls | null>(null)
	const canvasElementRef = useRef<HTMLDivElement | null>(null)

	const setCanvasElement = useCallback((element: HTMLDivElement | null) => {
		canvasElementRef.current = element
	}, [])

	const onInit = useCallback((instance: CanvasFlowControls) => {
		flowRef.current = instance
	}, [])

	// 노드 카드 삭제 버튼·설정 패널처럼 노드를 지목해 시작한 삭제인지. 이 경로는 포커스가 캔버스 밖(설정 패널)에 있거나,
	// 마우스 클릭이 브라우저에 따라 버튼에 포커스를 주지 않아 포커스로 판정할 수 없다.
	const isTargetedDeleteRef = useRef(false)
	// 확인 창을 기다리는 사이 채팅 반영·저장으로 캔버스가 다시 마운트되면, 기다리던 삭제는 옛 ReactFlow와 옛 렌더의 콜백으로
	// 이어져 옛 편집 문서로 덮어쓴다. 그래서 언마운트된 뒤 끝난 확인은 지우지 않는다.
	const isMountedRef = useRef(false)
	useEffect(() => {
		isMountedRef.current = true
		return () => {
			isMountedRef.current = false
		}
	}, [])

	const onBeforeDelete = useCallback<OnBeforeDelete<WorkflowNodeType, WorkflowEdgeType>>(
		async ({ nodes: targetNodes }) => {
			const isTargetedDelete = isTargetedDeleteRef.current
			isTargetedDeleteRef.current = false
			if (!isTargetedDelete && isFocusOutsideCanvas(canvasElementRef.current)) return false
			if (targetNodes.length === 0) return true
			const isConfirmed = await confirmNodesDelete(targetNodes)
			return isConfirmed && isMountedRef.current
		},
		[confirmNodesDelete]
	)

	/** 노드와 거기 이어진 연결을 지운다. `onBeforeDelete`의 확인을 거쳐 `onNodesChange` → `onNodesRemove`로 편집 문서에 반영된다. */
	const deleteNode = useCallback((nodeId: string) => {
		const flow = flowRef.current
		if (!flow) return
		isTargetedDeleteRef.current = true
		void flow.deleteElements({ nodes: [{ id: nodeId }] })
	}, [])

	const reduceMotion = useReducedMotion()

	// 캔버스를 다시 마운트하지 않고 노드를 붙여 보던 화면 위치를 유지한다.
	const appendCanvasNode = useCallback(
		(node: WorkflowNodeDto) => {
			// 표시용 data는 문서에서 다시 계산한 nodes prop 값을 쓰므로 여기서는 캔버스 노드 뼈대만 맞춘다.
			const [canvasNode] = toWorkflowCanvasNodes([node], new Map(), false)
			const nextNodes = [...nodesRef.current, canvasNode]
			nodesRef.current = nextNodes
			setNodes(nextNodes)
		},
		[setNodes]
	)

	/**
	 * 카탈로그 항목으로 새 노드를 만들어 지금 보이는 화면 가운데에 붙이고 `onNodeAdd`로 편집 문서에 반영한다.
	 * ReactFlow가 초기화되기 전(`onInit` 전)이거나 캔버스 요소가 없으면 아무것도 하지 않는다.
	 */
	const addCatalogNode = useCallback(
		(entry: NodeCatalogEntry) => {
			const flow = flowRef.current
			const rect = canvasElementRef.current?.getBoundingClientRect()
			if (!flow || !rect) return
			const viewportCenter = flow.screenToFlowPosition({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 })
			const position = placeNewNode(viewportCenter, nodesRef.current.map(getNodeRect))
			const node = createWorkflowNodeFromCatalogEntry(entry, position, crypto.randomUUID())
			appendCanvasNode(node)
			onNodeAdd(node)
		},
		[appendCanvasNode, onNodeAdd]
	)

	/**
	 * 카탈로그 항목으로 만든 노드를 `sourceNodeId` 노드 오른쪽에 붙이고 `원래 → 새 노드`로 연결한다. 원래 노드의 다른 연결은 그대로 둔다.
	 * 분기 노드면 `sourceHandle`(이을 출력 핸들 id)을 넘겨 그 갈래로 잇는다. `null`이면 이을 출력 핸들이 없는 분기 노드라 연결하지 않는다.
	 * 고르는 사이 원래 노드가 지워졌으면 `addCatalogNode`처럼 화면 가운데에 연결 없이 붙인다. 새 노드가 화면 밖이면 그쪽으로 화면을 옮긴다.
	 */
	const addNextCatalogNode = useCallback(
		(sourceNodeId: string, entry: NodeCatalogEntry, sourceHandle?: string | null) => {
			const source = nodesRef.current.find(node => node.id === sourceNodeId)
			if (!source) {
				addCatalogNode(entry)
				return
			}
			const flow = flowRef.current
			const rect = canvasElementRef.current?.getBoundingClientRect()
			if (!flow || !rect) return
			const position = placeNextNode(getNodeRect(source), nodesRef.current.map(getNodeRect))
			const node = createWorkflowNodeFromCatalogEntry(entry, position, crypto.randomUUID())
			appendCanvasNode(node)

			const connection = { source: sourceNodeId, target: node.id, sourceHandle: sourceHandle ?? null }
			if (sourceHandle !== null && isWorkflowConnectionValid(connection, nodesRef.current, edgesRef.current)) {
				const edge = createManualEdge(connection.source, connection.target, connection.sourceHandle)
				const nextEdges = addEdge(edge, edgesRef.current)
				edgesRef.current = nextEdges
				setEdges(nextEdges)
				onNodeAdd(node, nextEdges)
			} else {
				onNodeAdd(node)
			}

			const nodeRect = getNodeRect({ position })
			const visibleStart = flow.screenToFlowPosition({ x: rect.left, y: rect.top })
			const visibleEnd = flow.screenToFlowPosition({ x: rect.right, y: rect.bottom })
			const isVisible =
				nodeRect.x >= visibleStart.x &&
				nodeRect.y >= visibleStart.y &&
				nodeRect.x + nodeRect.width <= visibleEnd.x &&
				nodeRect.y + nodeRect.height <= visibleEnd.y
			if (!isVisible) {
				void flow.setCenter(nodeRect.x + nodeRect.width / 2, nodeRect.y + nodeRect.height / 2, {
					zoom: flow.getZoom(),
					duration: reduceMotion ? 0 : 200,
				})
			}
		},
		[addCatalogNode, appendCanvasNode, onNodeAdd, reduceMotion, setEdges]
	)

	/**
	 * 분기 노드 설정이 바뀌어 출력 핸들이 바뀌었을 때 그 노드 엣지의 conditionType을 옮기거나(값) 지운다(`null`).
	 * 편집 문서에는 반영하지 않고 바뀐 캔버스 연결 목록을 돌려준다. 노드 변경과 한 번에 커밋해야 앞 커밋을 덮어쓰지 않기 때문이다.
	 */
	const remapBranchEdges = useCallback(
		(nodeId: string, remap: ReadonlyMap<string, string | null>) => {
			const nextEdges = applyBranchHandleRemap(edgesRef.current, nodeId, remap)
			edgesRef.current = nextEdges
			setEdges(nextEdges)
			return nextEdges
		},
		[setEdges]
	)

	return {
		nodes,
		edges,
		onNodesChange,
		onEdgesChange,
		onConnect,
		onReconnect,
		onReconnectStart,
		onReconnectEnd,
		onNodeDragStop,
		onBeforeDelete,
		deleteNode,
		isValidConnection,
		setCanvasElement,
		onInit,
		addCatalogNode,
		addNextCatalogNode,
		remapBranchEdges,
	}
}

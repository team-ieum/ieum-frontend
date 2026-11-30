import type { Connection } from '@xyflow/react'
import type { WorkflowEdgeType, WorkflowNodeType } from '@/types/workflow'

type ConnectionCandidate = Pick<Connection, 'source' | 'target'> & Partial<Pick<Connection, 'sourceHandle'>>

/**
 * 캔버스에서 이으려는 연결이 올바른지. 자기 자신·트리거로 들어가는 연결, 순환, 같은 출력에서 같은 노드로 겹치는 연결을 막는다.
 * 분기 노드는 출력 핸들(`sourceHandle` = 엣지 `conditionType`)이 다르면 같은 노드로 이어도 된다.
 */
export const isWorkflowConnectionValid = (
	connection: ConnectionCandidate,
	nodes: WorkflowNodeType[],
	edges: WorkflowEdgeType[],
	excludedEdgeId?: string | null
) => {
	const { source, target } = connection
	const conditionType = connection.sourceHandle ?? null
	if (!source || !target || source === target) return false

	const sourceNode = nodes.find(node => node.id === source)
	const targetNode = nodes.find(node => node.id === target)
	if (!sourceNode || !targetNode || targetNode.data.role === 'trigger') return false

	const comparableEdges = excludedEdgeId ? edges.filter(edge => edge.id !== excludedEdgeId) : edges
	const isDuplicate = comparableEdges.some(
		edge => edge.source === source && edge.target === target && (edge.data?.conditionType ?? null) === conditionType
	)
	if (isDuplicate) return false

	const outgoing = new Map<string, string[]>()
	comparableEdges.forEach(edge => {
		const targets = outgoing.get(edge.source) ?? []
		targets.push(edge.target)
		outgoing.set(edge.source, targets)
	})

	const visited = new Set<string>()
	const pending = [target]

	while (pending.length > 0) {
		const current = pending.pop()!
		if (current === source) return false
		if (visited.has(current)) continue
		visited.add(current)
		pending.push(...(outgoing.get(current) ?? []))
	}

	return true
}

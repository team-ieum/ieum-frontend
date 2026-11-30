import { describe, expect, it } from 'vitest'
import type { WorkflowEdgeType } from '@/types/workflow'
import type { BranchHandle } from '@/types/workflowBranch'
import { applyBranchHandleRemap, getBranchEdgeView, pickNextBranchHandle } from '@/utils/workflow/branchEdges'
import { createWorkflowCanvasEdge } from '@/utils/workflow/mapWorkflowCanvas'

const HANDLES: BranchHandle[] = [
	{ id: 'b_aaaa0001', label: '긴급' },
	{ id: 'b_aaaa0002', label: '고액' },
	{ id: 'else', label: '그 외' },
]

const edge = (id: string, source: string, target: string, conditionType: string | null): WorkflowEdgeType =>
	createWorkflowCanvasEdge({ source, target, conditionType }, id)

describe('getBranchEdgeView', () => {
	it('conditionType과 같은 핸들에 붙이고 그 핸들 이름을 라벨로 쓴다', () => {
		expect(getBranchEdgeView('else', HANDLES)).toEqual({ sourceHandle: 'else', label: '그 외', isUnmatched: false })
	})

	it.each([
		['비어 있는', null],
		['지운 갈래를 가리키는', 'b_gone0001'],
	])('%s conditionType은 실행되지 않는 엣지로 알린다', (_, conditionType) => {
		expect(getBranchEdgeView(conditionType, HANDLES)).toEqual({
			sourceHandle: null,
			label: '갈래 없음 · 실행 안 됨',
			isUnmatched: true,
		})
	})
})

describe('pickNextBranchHandle', () => {
	it('아직 엣지가 없는 첫 핸들을 고른다', () => {
		const edges = [edge('e1', 'branch', 'a', 'b_aaaa0001'), edge('e2', 'other', 'b', 'b_aaaa0002')]

		expect(pickNextBranchHandle('branch', HANDLES, edges)).toBe('b_aaaa0002')
	})

	it('모든 핸들이 이어져 있으면 첫 핸들을 고르고, 핸들이 없으면 고르지 않는다', () => {
		const edges = HANDLES.map(handle => edge(handle.id, 'branch', 'a', handle.id))

		expect(pickNextBranchHandle('branch', HANDLES, edges)).toBe('b_aaaa0001')
		expect(pickNextBranchHandle('branch', [], edges)).toBeUndefined()
	})
})

describe('applyBranchHandleRemap', () => {
	it('그 노드의 엣지만 표대로 옮기거나 지우고 표에 없는 엣지는 그대로 둔다', () => {
		const edges = [
			edge('moved', 'branch', 'a', 'true'),
			edge('removed', 'branch', 'b', 'b_aaaa0002'),
			edge('orphan', 'branch', 'c', null),
			edge('other-node', 'other', 'd', 'b_aaaa0002'),
		]
		const remap = new Map<string, string | null>([
			['true', 'b_aaaa0001'],
			['b_aaaa0002', null],
		])

		const result = applyBranchHandleRemap(edges, 'branch', remap)

		expect(result.map(item => [item.id, item.data?.conditionType])).toEqual([
			['moved', 'b_aaaa0001'],
			['orphan', null],
			['other-node', 'b_aaaa0002'],
		])
	})
})

import { describe, expect, it } from 'vitest'
import { branchIfEntryFixture } from '@/mocks/fixtures/nodeCatalog'
import type { WorkflowNodeDto } from '@/types/workflowList'
import { toWorkflowCanvasNodes } from '@/utils/workflow/mapWorkflowCanvas'

const catalog = new Map([[branchIfEntryFixture.id, branchIfEntryFixture]])

const branchNode = (config: Record<string, unknown>): WorkflowNodeDto => ({
	id: 'branch-1',
	type: 'CONDITION',
	event: 'branch.if',
	label: '조건 분기',
	config,
})

describe('toWorkflowCanvasNodes 분기 노드', () => {
	it('갈래가 있으면 출력 핸들과 갈래 수 요약을 만들고 비어 있는 갈래 칸도 필수 입력으로 센다', () => {
		const node = branchNode({
			branches: [
				{ key: 'b_aaaa0001', name: '긴급', match: 'all', rules: [{ left: '', operator: 'contains', right: '긴급' }] },
				{
					key: 'b_aaaa0002',
					name: '고액',
					match: 'all',
					rules: [{ left: '{{nodes.t.output.amount}}', operator: 'greaterThan' }],
				},
			],
			operator: 'equals',
		})

		const [canvasNode] = toWorkflowCanvasNodes([node], new Map(), true, catalog)

		expect(canvasNode.data.branchHandles?.map(handle => handle.label)).toEqual(['긴급', '고액', '그 외'])
		expect(canvasNode.data.technicalDetails).toEqual([{ label: '갈래', value: '2개' }])
		expect(canvasNode.data.missingRequiredCount).toBe(1)
	})

	it('레거시 분기 노드는 비교 방식 요약과 참·그 외 핸들을 유지한다', () => {
		const [canvasNode] = toWorkflowCanvasNodes([branchNode({ operator: 'equals' })], new Map(), true, catalog)

		expect(canvasNode.data.technicalDetails).toEqual([{ label: '비교 방식', value: '같음 (equals)' }])
		expect(canvasNode.data.branchHandles?.map(handle => handle.id)).toEqual(['true', 'false'])
	})

	it('분기 노드가 아니면 출력 핸들 목록이 없다', () => {
		const [canvasNode] = toWorkflowCanvasNodes(
			[{ id: 'a', type: 'AI', event: 'ai.reasoning', label: 'AI', config: {} }],
			new Map(),
			false
		)

		expect(canvasNode.data.branchHandles).toBeUndefined()
	})
})

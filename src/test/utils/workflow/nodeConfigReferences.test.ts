import { describe, expect, it } from 'vitest'
import type { WorkflowNodeDto } from '@/types/workflowList'
import { findNodesReferencingMissingOutputs } from '@/utils/workflow/findNodeReferenceIssues'
import { collectNodeConfigReferences } from '@/utils/workflow/nodeReference'

// 표시 이름(`_names`)은 사용자가 고른 항목·시트 머리글 이름이라 참조식처럼 생겨도 참조가 아니다.
const HEADER_LIKE_REFERENCE = '{{nodes.sheet.output.missing}} (A)'

const createNode = (id: string, config: Record<string, unknown>): WorkflowNodeDto => ({
	id,
	type: 'ACTION',
	event: 'google_sheets.append',
	label: id,
	config,
})

describe('collectNodeConfigReferences', () => {
	it('어느 깊이의 _names 안 문자열도 참조로 모으지 않고, 실제 입력 값의 참조는 모은다', () => {
		const references = collectNodeConfigReferences({
			columns: { A: '{{nodes.t.output.name}}' },
			_names: { columns: { A: HEADER_LIKE_REFERENCE }, sheet_id: '{{nodes.x.output.y}}' },
			tools: [{ name: 'notion', config: { page: '{{nodes.t.output.page}}', _names: { page: '{{nodes.z.output.w}}' } } }],
		})

		expect(references.map(reference => `${reference.nodeId}.${reference.path}`)).toEqual(['t.name', 't.page'])
	})
})

describe('findNodesReferencingMissingOutputs의 _names', () => {
	it('표시 이름에만 참조식 모양이 있는 노드는 깨진 참조 노드로 보지 않는다', () => {
		const nodes = [
			createNode('names-only', { _names: { columns: { A: HEADER_LIKE_REFERENCE } } }),
			createNode('value', { columns: { A: '{{nodes.sheet.output.missing}}' } }),
		]

		expect(
			findNodesReferencingMissingOutputs('sheet', [{ path: 'row_number', title: '행 번호' }], nodes).map(node => node.id)
		).toEqual(['value'])
	})
})

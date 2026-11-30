import type { WorkflowEdgeType } from './workflow'

/** 분기 노드(`branch.if`) 갈래의 조건 하나. `right`는 비어 있음·참/거짓 비교처럼 기준값이 없는 비교에서 빠진다. */
export type BranchRule = {
	left: string
	operator: string
	right?: string
}

/** 갈래 묶기. `all`은 조건이 모두 맞아야, `any`는 하나라도 맞으면 갈래가 맞는다. */
type BranchMatch = 'all' | 'any' | (string & {})

/** 분기 노드 `config.branches`의 갈래 하나. `key`는 엣지 `conditionType`으로 쓰는 갈래 id라 만든 뒤 바꾸지 않는다. */
export type BranchDefinition = {
	key: string
	name: string
	match: BranchMatch
	rules: BranchRule[]
}

/** 분기 노드의 출력 핸들 하나. `id`는 이 핸들에서 그린 엣지의 `conditionType`이다. */
export type BranchHandle = {
	id: string
	label: string
}

/** 노드 테스트 응답 `data.detail`의 조건 하나. `left`·`right`는 참조식을 채운 실제 비교값이다. */
type BranchTestRuleDetail = {
	left: string
	operator: string
	right?: string
	passed: boolean
}

type BranchTestBranchDetail = {
	key: string
	name: string
	matched: boolean
	rules: BranchTestRuleDetail[]
}

/**
 * 분기 노드 테스트 직후 응답의 판단 근거(`data.detail`). 최신 샘플 조회(GET …/sample)에는 없다.
 * `picked`는 고른 갈래 key이고, 아무 갈래도 맞지 않아 그 외로 가면 `else`, 멈추면 빈 목록이다.
 * `warnings`는 값을 읽지 못해 거짓으로 본 조건의 안내 문구다.
 */
export type BranchTestDetail = {
	picked: string[]
	branches: BranchTestBranchDetail[]
	warnings: string[]
}

/**
 * 캔버스 연결 중 `nodeId`에서 나간 엣지의 conditionType을 옮김 표대로 바꾸거나(값) 지우고(`null`) 바뀐 캔버스 연결 목록을 돌려준다.
 * 캔버스가 마운트된 동안만 있고, 편집 문서에는 직접 커밋하지 않는다.
 */
export type RemapBranchEdges = (nodeId: string, remap: ReadonlyMap<string, string | null>) => WorkflowEdgeType[]

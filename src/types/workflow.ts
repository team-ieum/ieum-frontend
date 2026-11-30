import type { Edge, Node } from '@xyflow/react'
import type { ApiResponse } from './api'
import type { WorkflowDto, WorkflowEdgeDto, WorkflowNodeDto } from './workflowList'
import type { IntegrationBrand } from './integration'
import type { WorkflowNodeKind } from './workflowCommon'
import type { BranchHandle } from './workflowBranch'

export type WorkflowNodeRole = 'trigger' | 'ai' | 'action'
export type WorkflowNodeStatus = 'idle' | 'running' | 'success' | 'error' | 'waitingApproval' | 'skipped' | 'interrupted'
export type WorkflowNodeIconKey = 'play' | 'globe' | 'shuffle' | 'branch' | 'bot' | 'app' | 'approval' | 'workflow'

export type WorkflowTechnicalDetail = {
	label: string
	value: string
	/** 마우스를 올렸을 때 보여 줄 원문. 없으면 value를 쓴다. */
	title?: string
}

type WorkflowNodeData = {
	nodeType: string
	/** ACTION 노드 아이콘에 쓰는 연동 서비스 브랜드. 알 수 없는 brand는 비워 기본 아이콘을 쓴다. */
	brand?: IntegrationBrand
	/** 노드 카탈로그의 앱 키(예: `google_calendar`). 같은 brand 안에서 앱별 로고를 고를 때 쓴다. 카탈로그를 받기 전이거나 카탈로그 밖 노드면 비어 있다. */
	app?: string
	role: WorkflowNodeRole
	typeLabel: string
	step: number
	title: string
	description?: string
	technicalDetails: WorkflowTechnicalDetail[]
	modelId?: string
	modelName?: string
	/** 노드 카탈로그에 없는 event라 화면에서 설정할 수 없는 노드인지 여부. */
	isOutsideCatalog: boolean
	/** 설정 폼에서 채울 수 있는 칸 중 비어 있는 필수 칸 수. 카탈로그를 받기 전이거나 카탈로그 밖 노드면 0이다. */
	missingRequiredCount: number
	/** 분기 노드의 출력 핸들(위에서부터). 분기 노드가 아니면 없고, 하나뿐인 기본 출력 핸들을 쓴다. */
	branchHandles?: BranchHandle[]
	/** 설정 패널이 이 노드를 편집 중인지 여부. 캔버스 표시 단계에서만 채운다. */
	isSettingsOpen?: boolean
	/** 저장된 버전 기준 서버 검사 오류 수. 캔버스 표시 단계에서만 채운다. */
	validationErrorCount?: number
	status: WorkflowNodeStatus
	technicalMode: boolean
}

export type WorkflowNodeType = Node<WorkflowNodeData, 'workflowNode'>

type WorkflowEdgeData = {
	/** 서버가 발급한 엣지 id. 캔버스에서 새로 이은 엣지와 레거시 엣지는 없다. */
	serverId?: string
	conditionType?: string | null
	flowing?: boolean
	/** 분기 노드 엣지의 라벨(갈래 이름). 캔버스 표시 단계에서만 채운다. */
	label?: string
	/** 분기 노드 엣지인데 `conditionType`이 어느 핸들에도 맞지 않아 실행되지 않는지. 캔버스 표시 단계에서만 채운다. */
	isUnmatchedBranch?: boolean
}

export type WorkflowEdgeType = Edge<WorkflowEdgeData>

type CreateWorkflowNodeDto = {
	id: string
	event: string
	type?: WorkflowNodeKind
	label: string
	config: Record<string, unknown>
}

type CreateWorkflowEdgeDto = {
	id?: string
	source: string
	target: string
	conditionType?: string
}

// 트리거는 서버가 노드에서 계산하므로 최상위 triggerType·cronExpression은 보내지 않는다.
export type CreateWorkflowRequest = {
	name: string
	description?: string
	nodes: CreateWorkflowNodeDto[]
	edges: CreateWorkflowEdgeDto[]
}

export type CreateWorkflowResponse = ApiResponse<WorkflowDto>

export type UpdateWorkflowRequest = {
	name: string
	description?: string
	nodes: WorkflowNodeDto[]
	edges: WorkflowEdgeDto[]
}

export type UpdateWorkflowResponse = ApiResponse<WorkflowDto>

export interface WorkflowExecutionDto {
	id: string
	workflowId: string
	workflowVersionId: string
	status: string
	triggerType: string
	startedAt: string
	finishedAt: string
	createdAt: string
}

export interface ExecuteWorkflowRequest {
	triggerData?: Record<string, unknown>
}

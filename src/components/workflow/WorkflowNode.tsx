import { Handle, Position, useUpdateNodeInternals, type NodeProps } from '@xyflow/react'
import { motion } from 'framer-motion'
import { useContext, useEffect, useRef, type CSSProperties } from 'react'
import {
	Blocks,
	Bot,
	Check,
	CircleAlert,
	CircleDashed,
	GitBranch,
	Globe2,
	LoaderCircle,
	Play,
	Plus,
	Shuffle,
	Trash2,
	UserCheck,
	Workflow,
} from 'lucide-react'
import { WorkflowNodeActionsContext } from '@/components/workflow/WorkflowNodeActionsContext'
import { getAppIcon, getBrandConfig } from '@/constants/integration/brandConfig'
import { getWorkflowNodeMeta, WORKFLOW_NODE_STATUS } from '@/constants/workflow/workflowNode'
import type { IntegrationBrand } from '@/types/integration'
import type { WorkflowNodeIconKey, WorkflowNodeStatus, WorkflowNodeType } from '@/types/workflow'
import type { BranchHandle } from '@/types/workflowBranch'
import { cn } from '@/utils/cn'

const STATUS_CLASS: Record<WorkflowNodeStatus, string> = {
	idle: 'bg-[#eef1f3] text-[#5a6975]',
	running: 'bg-[#e1f3f7] text-[#087a95]',
	success: 'bg-[#e5f3ec] text-[#287357]',
	error: 'bg-[#fff0ec] text-[#a84c36]',
	waitingApproval: 'bg-[#fff1d6] text-[#9a6700]',
	skipped: 'bg-[#eef1f3] text-[#5a6975]',
	interrupted: 'bg-[#fff1d6] text-[#9a6700]',
}

const HANDLE_CLASS = cn(
	'z-3! size-4.5! cursor-crosshair! border-[3px]! border-white!',
	'bg-(--node-color)! shadow-[0_0_0_2px_var(--node-color),0_3px_8px_rgba(28,54,65,0.2)]!'
)

export const NodeTypeIcon = ({ iconKey }: { iconKey: WorkflowNodeIconKey }) => {
	if (iconKey === 'play') return <Play size={20} aria-hidden='true' />
	if (iconKey === 'globe') return <Globe2 size={20} aria-hidden='true' />
	if (iconKey === 'shuffle') return <Shuffle size={20} aria-hidden='true' />
	if (iconKey === 'branch') return <GitBranch size={20} aria-hidden='true' />
	if (iconKey === 'bot') return <Bot size={20} aria-hidden='true' />
	if (iconKey === 'app') return <Blocks size={20} aria-hidden='true' />
	if (iconKey === 'approval') return <UserCheck size={20} aria-hidden='true' />
	return <Workflow size={20} aria-hidden='true' />
}

const NodeIcon = ({ iconKey, brand, app }: { iconKey: WorkflowNodeIconKey; brand?: IntegrationBrand; app?: string }) => {
	if (!brand) {
		return (
			<span
				className={cn(
					'grid size-8 shrink-0 place-items-center rounded-[0.65rem] bg-(--node-color) text-white',
					'[box-shadow:0_4px_0_color-mix(in_srgb,var(--node-color)_78%,black)]'
				)}
			>
				<NodeTypeIcon iconKey={iconKey} />
			</span>
		)
	}

	const brandConfig = getBrandConfig(brand)

	// 헤더 라벨이 서비스 이름을 이미 읽어 주므로 로고는 보조기기에서 숨긴다.
	return (
		<span
			aria-hidden='true'
			className={cn(
				'grid size-8 shrink-0 place-items-center rounded-[0.65rem] bg-(--brand-tint)',
				'[box-shadow:0_4px_0_color-mix(in_srgb,var(--brand-tint)_70%,black)]'
			)}
			style={{ '--brand-tint': brandConfig.tint } as CSSProperties}
		>
			{getAppIcon(brand, app)}
		</span>
	)
}

const StatusIcon = ({ status }: { status: WorkflowNodeStatus }) => {
	if (status === 'running')
		return <LoaderCircle className='animate-spin motion-reduce:animate-none' size={14} aria-hidden='true' />
	if (status === 'success') return <Check size={14} aria-hidden='true' />
	if (status === 'error' || status === 'interrupted' || status === 'waitingApproval')
		return <CircleAlert size={14} aria-hidden='true' />
	return <CircleDashed size={14} aria-hidden='true' />
}

type BranchHandleListProps = {
	nodeId: string
	/** 위에서부터 보여 줄 갈래 출력 핸들. */
	handles: BranchHandle[]
}

/**
 * 분기 노드의 갈래 줄과 줄마다의 출력 핸들. 핸들 id가 그 핸들에서 그린 엣지의 conditionType이다.
 * ReactFlow는 노드 크기가 바뀔 때만 핸들 위치를 다시 재므로, 갈래 방식으로 바꾸기·순서 이동처럼 줄 수가 같은 채
 * 핸들이 바뀌면 옛 위치를 써서 엣지가 사라지거나 다른 줄에 붙는다. 그래서 핸들 id 순서가 바뀔 때마다 다시 재게 한다.
 * 처음 그릴 때는 ReactFlow가 스스로 재므로 부르지 않는다. 마운트 때 부르면 개발 모드 StrictMode의 effect 재실행이
 * 다른 노드를 재기 전에 fitView를 먼저 끝내, 화면이 이 노드에만 맞춰진다.
 */
const BranchHandleList = ({ nodeId, handles }: BranchHandleListProps) => {
	const updateNodeInternals = useUpdateNodeInternals()
	const handleIds = handles.map(handle => handle.id).join('\n')
	const measuredHandleIdsRef = useRef(handleIds)
	useEffect(() => {
		if (measuredHandleIdsRef.current === handleIds) return
		measuredHandleIdsRef.current = handleIds
		updateNodeInternals(nodeId)
	}, [nodeId, handleIds, updateNodeInternals])

	// 갈래 0개에 '여기서 멈추기'면 출력 핸들이 없어 ReactFlow가 남은 '갈래 없음' 연결의 시작점을 못 찾고 그 연결을 그리지 않는다.
	// 새 연결은 받지 않는 보이지 않는 앵커를 둬 그 연결과 경고 라벨이 계속 보이게 한다.
	if (handles.length === 0) {
		return (
			<Handle
				type='source'
				position={Position.Right}
				isConnectable={false}
				aria-hidden='true'
				className='pointer-events-none! opacity-0!'
			/>
		)
	}

	return (
		<ul aria-label='갈래' className='m-0 flex list-none flex-col gap-0.5 border-t border-neutral-200 p-0 py-1.5'>
			{handles.map(handle => (
				// 핸들은 이 줄의 오른쪽 끝(노드 테두리 안쪽)에 붙는다.
				<li key={handle.id} className='relative flex min-h-6 items-center justify-end pr-4 pl-[0.85rem]'>
					<span className='min-w-0 truncate typo-caption2_bold text-(--node-color)' title={handle.label}>
						{handle.label}
					</span>
					<Handle
						type='source'
						id={handle.id}
						position={Position.Right}
						className={HANDLE_CLASS}
						aria-label={`${handle.label} 갈래 출력`}
					/>
				</li>
			))}
		</ul>
	)
}

const WorkflowNode = ({ id, data, selected }: NodeProps<WorkflowNodeType>) => {
	const status = WORKFLOW_NODE_STATUS[data.status]
	const nodeMeta = getWorkflowNodeMeta(data.nodeType)
	const actions = useContext(WorkflowNodeActionsContext)

	return (
		<motion.article
			initial={{ opacity: 0 }}
			animate={{ opacity: 1 }}
			transition={{ duration: 0.25, delay: (data.step - 1) * 0.06, ease: 'easeOut' }}
			className={cn(
				'relative w-66 rounded-[1.2rem] border-2 border-(--node-color) bg-white',
				'shadow-[0.5rem_0.6rem_0_var(--node-tint),0_14px_30px_rgba(65,52,139,0.1)]',
				data.isSettingsOpen && 'outline-3 outline-offset-3 outline-main-blue',
				'group/node',
				nodeMeta.toneClass
			)}
		>
			{data.role === 'trigger' ? null : <Handle type='target' position={Position.Left} className={HANDLE_CLASS} />}
			{/* 분기 노드는 갈래 줄마다 출력 핸들을 따로 둔다. */}
			{data.branchHandles ? null : <Handle type='source' position={Position.Right} className={HANDLE_CLASS} />}
			{actions ? (
				<button
					type='button'
					// 핸들 드래그로 연결을 그리는 영역 밖에 두고, 누를 때 노드 드래그·캔버스 이동이 시작되지 않게 한다.
					// ReactFlow 노드 래퍼는 Enter·Space·화살표를 노드 선택·이동으로 처리해, 키보드로 누르면 노드가 선택된 채
					// 팔레트가 열리고 Backspace로 그 노드가 지워질 수 있다. 키 입력은 버튼 기본 동작(click)만 쓰게 전파를 막는다.
					onKeyDown={event => event.stopPropagation()}
					onClick={event => {
						event.stopPropagation()
						actions.onAddNext(id, event.currentTarget)
					}}
					aria-label={`${data.title} 뒤에 노드 추가`}
					title='다음 노드 추가'
					className={cn(
						'nodrag nopan absolute top-1/2 -right-10 grid size-7 -translate-y-1/2 cursor-pointer place-items-center rounded-full',
						'border-2 border-(--node-color) bg-white text-(--node-color) shadow-sm transition-opacity',
						'hover:bg-(--node-tint) focus-visible:opacity-100 motion-reduce:transition-none',
						'group-hover/node:opacity-100 group-focus-within/node:opacity-100',
						selected || data.isSettingsOpen ? 'opacity-100' : 'opacity-0'
					)}
				>
					<Plus size={14} aria-hidden='true' />
				</button>
			) : null}

			<header
				className={cn(
					'flex min-h-[2.9rem] items-center gap-[0.45rem] rounded-t-[1rem] border-b px-[0.65rem] py-[0.45rem]',
					'bg-(--node-tint) text-[0.72rem] font-bold text-(--node-color)',
					'border-b-[color-mix(in_srgb,var(--node-color)_28%,white)]'
				)}
			>
				<NodeIcon iconKey={nodeMeta.iconKey} brand={data.brand} app={data.app} />
				<span>{data.typeLabel}</span>
				<motion.span
					key={data.status}
					initial={{ scale: 0, opacity: 0 }}
					animate={{ scale: 1, opacity: 1 }}
					transition={{ type: 'spring', stiffness: 400, damping: 20 }}
					className={cn(
						'ml-auto inline-flex size-[1.55rem] items-center justify-center rounded-full',
						STATUS_CLASS[data.status]
					)}
					title={status.description}
					role='img'
					aria-label={status.label}
				>
					<StatusIcon status={data.status} />
				</motion.span>
				{actions ? (
					<button
						type='button'
						// 다음 노드 추가 버튼과 같은 이유로 키 입력을 노드 래퍼로 올리지 않고, 클릭이 설정 패널을 열지 않게 한다.
						onKeyDown={event => event.stopPropagation()}
						onClick={event => {
							event.stopPropagation()
							actions.onDelete(id)
						}}
						aria-label={`${data.title} 삭제`}
						title='노드 삭제'
						className={cn(
							'nodrag nopan grid size-6 shrink-0 cursor-pointer place-items-center rounded-full text-neutral-500 transition-opacity',
							'hover:bg-danger-50 hover:text-danger-700 focus-visible:opacity-100 motion-reduce:transition-none',
							'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-main-blue',
							'group-hover/node:pointer-events-auto group-hover/node:opacity-100',
							'group-focus-within/node:pointer-events-auto group-focus-within/node:opacity-100',
							// 숨겨진 버튼은 누를 수 없게 한다. hover가 없는 터치 화면에서 보이지 않는 버튼을 탭해 바로 지우는 일을 막는다.
							selected || data.isSettingsOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
						)}
					>
						<Trash2 size={14} aria-hidden='true' />
					</button>
				) : null}
			</header>

			<div className='flex flex-col gap-[0.55rem] p-[0.85rem]'>
				<div className='flex items-center gap-[0.55rem]'>
					<span className='grid size-6 shrink-0 place-items-center rounded-full bg-(--node-color) text-[0.7rem] font-bold text-white'>
						<span aria-hidden='true'>{data.step}</span>
						<span className='sr-only'>{data.step}단계</span>
					</span>
					<h3
						className='min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-[0.9rem] font-bold text-[#27273b]'
						title={data.title}
					>
						{data.title}
					</h3>
				</div>

				{data.technicalMode && data.technicalDetails.length > 0 ? (
					<dl
						className={cn(
							'm-0 grid gap-[0.4rem] rounded-[0.65rem] border p-[0.6rem_0.65rem]',
							'border-[color-mix(in_srgb,var(--node-color)_24%,white)]',
							'[background:color-mix(in_srgb,var(--node-tint)_55%,white)]'
						)}
					>
						{data.technicalDetails.map(detail => (
							<div key={detail.label} className='grid grid-cols-[4.1rem_minmax(0,1fr)] items-center gap-[0.45rem]'>
								<dt className='text-[0.64rem] leading-normal font-bold text-[color-mix(in_srgb,var(--node-color)_72%,#32313c)]'>
									{detail.label}
								</dt>
								<dd
									className='m-0 min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-[0.66rem] leading-normal font-semibold text-[#353442]'
									title={detail.title ?? detail.value}
								>
									{detail.value}
								</dd>
							</div>
						))}
					</dl>
				) : data.technicalMode ? (
					<p className='m-0 min-h-[1.95rem] text-[0.68rem] leading-[1.45] text-[#6d6b7c]'>표시할 기술 정보가 없어요</p>
				) : (
					<p className='m-0 min-h-[1.95rem] text-[0.68rem] leading-[1.45] text-[#6d6b7c]'>{data.description}</p>
				)}

				{data.validationErrorCount ? (
					<span className='inline-flex w-fit items-center gap-1 rounded-full bg-danger-100 px-[0.55rem] py-[0.2rem] typo-caption3_bold text-danger-900'>
						<CircleAlert size={11} aria-hidden='true' />
						검사 문제 {data.validationErrorCount}건
					</span>
				) : null}

				{data.missingRequiredCount > 0 ? (
					<span className='inline-flex w-fit items-center gap-1 rounded-full bg-[#fff1d6] px-[0.55rem] py-[0.2rem] text-[0.62rem] font-bold text-[#9a6700]'>
						<CircleAlert size={11} aria-hidden='true' />
						필수 입력 {data.missingRequiredCount}개 비어 있음
					</span>
				) : null}

				{data.isOutsideCatalog ? (
					<span className='inline-flex w-fit items-center rounded-full bg-[#eef1f3] px-[0.55rem] py-[0.2rem] text-[0.62rem] font-bold text-[#5a6975]'>
						지원하지 않는 작업 · 읽기 전용
					</span>
				) : null}

				{data.role === 'ai' && !data.technicalMode ? (
					<span
						className={cn(
							'inline-flex min-h-8 w-full items-center rounded-[0.65rem] border px-[0.6rem] py-[0.28rem]',
							'bg-(--node-tint) text-[0.67rem] font-bold text-(--node-color)',
							'border-[color-mix(in_srgb,var(--node-color)_30%,white)]'
						)}
					>
						{data.modelName ?? '모델 정보 없음'}
					</span>
				) : null}
			</div>

			{data.branchHandles ? <BranchHandleList nodeId={id} handles={data.branchHandles} /> : null}
		</motion.article>
	)
}

export default WorkflowNode

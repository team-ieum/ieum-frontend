import { EdgeLabelRenderer, EdgeToolbar, getBezierPath, type EdgeProps, useReactFlow } from '@xyflow/react'
import { motion, useReducedMotion } from 'framer-motion'
import { Trash2 } from 'lucide-react'
import { WORKFLOW_EDGE_ACTIVE_COLOR, WORKFLOW_EDGE_COLOR, WORKFLOW_EDGE_WARNING_COLOR } from '@/constants/workflow/workflowEdge'
import type { WorkflowEdgeType } from '@/types/workflow'
import { cn } from '@/utils/cn'

// 라벨과 겹치지 않게 삭제 버튼을 라벨 아래로 내린다.
const TOOLBAR_OFFSET_WITH_LABEL = 26

// 엣지가 그려지는(draw-in) 애니메이션. pathLength 0→1로 stroke를 점진적으로 채운다.
// data.flowing=true면 실행 중 데이터 흐름을 나타내는 대시 흐름을 위에 덧그린다.
// 분기 노드 엣지는 가운데에 갈래 이름(data.label)을 붙이고, 실행되지 않는 엣지(data.isUnmatchedBranch)는 경고색 점선으로 그린다.
const AnimatedEdge = ({
	id,
	sourceX,
	sourceY,
	targetX,
	targetY,
	sourcePosition,
	targetPosition,
	markerEnd,
	style,
	data,
	selected,
}: EdgeProps<WorkflowEdgeType>) => {
	const { deleteElements } = useReactFlow()
	const [edgePath, toolbarX, toolbarY] = getBezierPath({
		sourceX,
		sourceY,
		sourcePosition,
		targetX,
		targetY,
		targetPosition,
	})

	const flowing = Boolean(data?.flowing)
	const label = data?.label
	const isUnmatched = Boolean(data?.isUnmatchedBranch)
	const reduceMotion = useReducedMotion()

	return (
		<>
			<motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2 }}>
				{isUnmatched ? (
					// 실행되지 않는 엣지는 그려지는 애니메이션 없이 경고색 점선 하나로 그린다.
					// framer-motion의 pathLength 애니메이션은 그 경로의 stroke-dasharray를 직접 덮어써 점선이 보이지 않고,
					// motion 경로의 style 변경은 다음 프레임에야 반영돼 아래에 실선이 겹쳐 남을 수 있다.
					<path
						id={id}
						d={edgePath}
						fill='none'
						className='react-flow__edge-path'
						style={{
							...style,
							stroke: WORKFLOW_EDGE_WARNING_COLOR,
							strokeWidth: selected ? 2.5 : 1.5,
							strokeDasharray: '5 5',
						}}
						markerEnd={markerEnd}
					/>
				) : (
					<motion.path
						id={id}
						d={edgePath}
						fill='none'
						className='react-flow__edge-path'
						style={{ stroke: WORKFLOW_EDGE_COLOR, ...style, strokeWidth: selected ? 2.5 : 1.5 }}
						markerEnd={markerEnd}
						initial={{ pathLength: 0 }}
						animate={{ pathLength: 1 }}
						transition={{ duration: 0.6, ease: 'easeInOut' }}
					/>
				)}
				{flowing && (
					<motion.path
						d={edgePath}
						fill='none'
						style={{
							stroke: WORKFLOW_EDGE_ACTIVE_COLOR,
							strokeWidth: 2.5,
							strokeDasharray: '6 8',
							strokeLinecap: 'round',
						}}
						// reduced-motion에서는 무한 대시 흐름을 멈추고 실행 중 표시만 정적으로 남긴다.
						initial={{ strokeDashoffset: reduceMotion ? 0 : 28 }}
						animate={{ strokeDashoffset: 0 }}
						transition={reduceMotion ? { duration: 0 } : { duration: 0.7, repeat: Infinity, ease: 'linear' }}
					/>
				)}
			</motion.g>
			{label ? (
				<EdgeLabelRenderer>
					<span
						className={cn(
							'nodrag nopan pointer-events-none absolute max-w-40 -translate-1/2 truncate rounded-full border bg-neutral-white px-2 py-0.5',
							'typo-caption3_bold shadow-sm',
							isUnmatched ? 'border-danger-300 text-danger-700' : 'border-neutral-200 text-neutral-700'
						)}
						// 라벨 위치는 엣지 경로에서 계산하는 값이라 인라인으로 준다.
						style={{ left: toolbarX, top: toolbarY }}
					>
						{label}
					</span>
				</EdgeLabelRenderer>
			) : null}
			<EdgeToolbar
				edgeId={id}
				x={toolbarX}
				y={label ? toolbarY + TOOLBAR_OFFSET_WITH_LABEL : toolbarY}
				isVisible={selected}
			>
				<button
					type='button'
					aria-label='연결 삭제'
					onClick={() => void deleteElements({ edges: [{ id }] })}
					className='nodrag nopan grid size-9 cursor-pointer place-items-center rounded-full border border-red-200 bg-white text-red-500 shadow-md transition-colors hover:bg-red-50'
				>
					<Trash2 size={16} aria-hidden='true' />
				</button>
			</EdgeToolbar>
		</>
	)
}

export default AnimatedEdge

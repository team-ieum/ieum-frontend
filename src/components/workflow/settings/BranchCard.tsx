import { ChevronDown, ChevronUp, Plus, Trash2, X } from 'lucide-react'
import { useId } from 'react'
import NodeSettingsField from '@/components/workflow/settings/NodeSettingsField'
import WorkflowValidationIssueList from '@/components/workflow/WorkflowValidationIssueList'
import type { NodeBranch, NodeBranchList } from '@/hooks/workflow/useNodeBranches'
import type { NodeReferenceSource } from '@/types/nodeReference'
import type { WorkflowValidationErrorDto } from '@/types/workflowValidation'
import { cn } from '@/utils/cn'
import { MAX_BRANCH_RULES } from '@/utils/workflow/branchNode'

const ICON_BUTTON_CLASS = cn(
	'grid size-7 shrink-0 cursor-pointer place-items-center rounded-lg text-neutral-500 hover:bg-neutral-100',
	'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-main-blue',
	'disabled:cursor-not-allowed disabled:text-neutral-300 disabled:hover:bg-transparent'
)
const ADD_RULE_BUTTON_CLASS = cn(
	'inline-flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg border border-dashed border-neutral-300 bg-neutral-white px-2.5 py-1.5',
	'typo-caption1_semibold text-main-deep-blue hover:bg-neutral-50',
	'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-main-blue',
	'aria-disabled:cursor-not-allowed aria-disabled:bg-neutral-50 aria-disabled:text-neutral-400'
)

type BranchCardProps = {
	branch: NodeBranch
	/** 위에서부터의 순서(0부터). 서버가 이 순서로 갈래를 확인한다. */
	index: number
	branchCount: number
	references?: NodeReferenceSource
	validationErrorsByPath?: ReadonlyMap<string, WorkflowValidationErrorDto[]>
	onFieldChange: NodeBranchList['changeField']
	onMove: (direction: -1 | 1) => void
	onRemove: () => void
	onAddRule: () => void
	onRemoveRule: (ruleIndex: number) => void
}

/** 갈래 하나의 이름·조건 묶기와 조건 목록. 순서 옮기기·지우기 버튼을 머리에 둔다. */
const BranchCard = ({
	branch,
	index,
	branchCount,
	references,
	validationErrorsByPath,
	onFieldChange,
	onMove,
	onRemove,
	onAddRule,
	onRemoveRule,
}: BranchCardProps) => {
	const titleId = useId()
	const limitId = useId()

	const renderFields = (fields: NodeBranch['fields']) =>
		fields.map(({ field, value }) => (
			<NodeSettingsField
				key={field.path}
				field={field}
				value={value}
				references={references}
				validationErrors={validationErrorsByPath?.get(field.path)}
				onChange={next => onFieldChange(field, next)}
			/>
		))

	return (
		<li aria-labelledby={titleId} className='flex flex-col gap-3 rounded-xl border border-neutral-200 bg-neutral-white p-3'>
			<div className='flex items-center gap-1'>
				<h4 id={titleId} className='m-0 min-w-0 flex-1 truncate typo-body3_semibold text-main-deep-blue'>
					{index + 1}. {branch.title}
				</h4>
				<button
					type='button'
					onClick={() => onMove(-1)}
					disabled={index === 0}
					aria-label={`${branch.title} 갈래 위로`}
					className={ICON_BUTTON_CLASS}
				>
					<ChevronUp size={16} aria-hidden='true' />
				</button>
				<button
					type='button'
					onClick={() => onMove(1)}
					disabled={index === branchCount - 1}
					aria-label={`${branch.title} 갈래 아래로`}
					className={ICON_BUTTON_CLASS}
				>
					<ChevronDown size={16} aria-hidden='true' />
				</button>
				<button
					type='button'
					onClick={onRemove}
					aria-label={`${branch.title} 갈래 지우기`}
					className={cn(ICON_BUTTON_CLASS, 'hover:bg-danger-50 hover:text-danger-700')}
				>
					<Trash2 size={15} aria-hidden='true' />
				</button>
			</div>
			<WorkflowValidationIssueList errors={validationErrorsByPath?.get(branch.path) ?? []} />
			{renderFields(branch.fields)}
			<div className='flex flex-col gap-2'>
				<p className='m-0 typo-caption1_bold text-neutral-700'>조건</p>
				<WorkflowValidationIssueList errors={validationErrorsByPath?.get(branch.rulesPath) ?? []} />
				{branch.rules.length === 0 ? (
					<p className='m-0 typo-caption1_regular text-warning-700'>조건을 하나 이상 넣어 주세요.</p>
				) : (
					<ol className='m-0 flex list-none flex-col gap-2 p-0'>
						{branch.rules.map((rule, ruleIndex) => (
							// 조건에는 고유 id가 없어 순서로 구분한다. 칸 입력값은 값이 바뀌면 다시 맞춘다.
							<li
								key={rule.path}
								aria-label={`조건 ${ruleIndex + 1}`}
								className='flex flex-col gap-2 rounded-lg bg-neutral-50 p-2.5'
							>
								<div className='flex items-center justify-between gap-2'>
									<span className='typo-caption1_semibold text-neutral-600'>조건 {ruleIndex + 1}</span>
									<button
										type='button'
										onClick={() => onRemoveRule(ruleIndex)}
										aria-label={`${branch.title} 갈래 조건 ${ruleIndex + 1} 지우기`}
										className={ICON_BUTTON_CLASS}
									>
										<X size={14} aria-hidden='true' />
									</button>
								</div>
								<WorkflowValidationIssueList errors={validationErrorsByPath?.get(rule.path) ?? []} />
								{renderFields(rule.fields)}
							</li>
						))}
					</ol>
				)}
				{/* disabled로 막으면 10번째 조건을 추가한 순간 포커스가 body로 빠져, 누르기만 막는다. */}
				<button
					type='button'
					onClick={() => {
						if (branch.canAddRule) onAddRule()
					}}
					aria-disabled={!branch.canAddRule || undefined}
					aria-describedby={branch.canAddRule ? undefined : limitId}
					className={ADD_RULE_BUTTON_CLASS}
				>
					<Plus size={14} aria-hidden='true' />
					조건 추가
				</button>
				{branch.canAddRule ? null : (
					<p id={limitId} className='m-0 typo-caption1_regular text-neutral-500'>
						조건은 갈래마다 {MAX_BRANCH_RULES}개까지 넣을 수 있어요.
					</p>
				)}
			</div>
		</li>
	)
}

export default BranchCard

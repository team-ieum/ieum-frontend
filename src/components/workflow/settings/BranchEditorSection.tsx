import { Plus } from 'lucide-react'
import { useId } from 'react'
import BranchCard from '@/components/workflow/settings/BranchCard'
import WorkflowValidationIssueList from '@/components/workflow/WorkflowValidationIssueList'
import type { NodeBranches } from '@/hooks/workflow/useNodeBranches'
import type { NodeReferenceSource } from '@/types/nodeReference'
import type { WorkflowValidationErrorDto } from '@/types/workflowValidation'
import { cn } from '@/utils/cn'
import { MAX_BRANCHES } from '@/utils/workflow/branchNode'

const BUTTON_CLASS = cn(
	'inline-flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg border px-2.5 py-1.5',
	'typo-body3_semibold text-main-deep-blue hover:bg-neutral-50',
	'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-main-blue',
	'aria-disabled:cursor-not-allowed aria-disabled:bg-neutral-50 aria-disabled:text-neutral-400'
)

type BranchEditorSectionProps = {
	branches: NodeBranches
	references?: NodeReferenceSource
	/** 칸 path별 서버 검사 오류. 갈래 칸 path(`config.branches.<i>.…`)로 찾는다. */
	validationErrorsByPath?: ReadonlyMap<string, WorkflowValidationErrorDto[]>
}

/**
 * 분기 노드 설정 패널의 갈래 편집기. 갈래마다 이름·조건 묶기·조건 목록을 편집하고 위아래로 순서를 바꾼다.
 * 레거시 노드는 갈래 방식으로 바꾸는 안내와 버튼만 보여 준다.
 */
const BranchEditorSection = ({ branches, references, validationErrorsByPath }: BranchEditorSectionProps) => {
	const titleId = useId()
	const limitId = useId()

	if (branches.kind === 'legacy') {
		return (
			<section aria-labelledby={titleId} className='flex flex-col gap-2 rounded-lg bg-neutral-100 px-3 py-2.5'>
				<h3 id={titleId} className='m-0 typo-body3_semibold text-main-deep-blue'>
					옛 방식 분기 노드
				</h3>
				<p className='m-0 typo-caption1_regular text-neutral-600'>
					갈래 방식으로 바꾸면 갈래를 여러 개 만들 수 있어요. 지금 조건은 첫 갈래로 옮기고, '참' 연결은 첫 갈래로, '그
					외' 연결은 '그 외' 갈래로 옮겨요.
				</p>
				<button
					type='button'
					onClick={branches.convert}
					className={cn(BUTTON_CLASS, 'border-neutral-300 bg-neutral-white')}
				>
					갈래 방식으로 바꾸기
				</button>
			</section>
		)
	}

	const { field, canAddBranch } = branches

	return (
		<section aria-labelledby={titleId} className='flex flex-col gap-2'>
			<h3 id={titleId} className='m-0 typo-body3_semibold text-main-deep-blue'>
				{field.title}
			</h3>
			<p className='m-0 typo-caption1_regular text-neutral-500'>
				위에서부터 차례로 확인해요. 갈래를 지우면 그 갈래에 이어진 연결도 함께 지워져요.
			</p>
			<WorkflowValidationIssueList errors={validationErrorsByPath?.get(field.path) ?? []} />
			{branches.branches.length === 0 ? (
				<p className='m-0 typo-caption1_regular text-neutral-500'>
					갈래가 없어요. 아무 갈래도 맞지 않은 것으로 보고 아래 '아무 갈래도 안 맞으면' 설정을 따라요.
				</p>
			) : (
				<ol className='m-0 flex list-none flex-col gap-2 p-0'>
					{branches.branches.map((branch, index) => (
						<BranchCard
							key={branch.id}
							branch={branch}
							index={index}
							branchCount={branches.branches.length}
							references={references}
							validationErrorsByPath={validationErrorsByPath}
							onFieldChange={branches.changeField}
							onMove={direction => branches.moveBranch(index, direction)}
							onRemove={() => branches.removeBranch(index)}
							onAddRule={() => branches.addRule(index)}
							onRemoveRule={ruleIndex => branches.removeRule(index, ruleIndex)}
						/>
					))}
				</ol>
			)}
			{/* disabled로 막으면 10번째 갈래를 추가한 순간 포커스가 body로 빠져, 누르기만 막는다. */}
			<button
				type='button'
				onClick={() => {
					if (canAddBranch) branches.addBranch()
				}}
				aria-disabled={!canAddBranch || undefined}
				aria-describedby={canAddBranch ? undefined : limitId}
				className={cn(BUTTON_CLASS, 'border-dashed border-neutral-300 bg-neutral-white')}
			>
				<Plus size={14} aria-hidden='true' />
				갈래 추가
			</button>
			{canAddBranch ? null : (
				<p id={limitId} className='m-0 typo-caption1_regular text-neutral-500'>
					갈래는 {MAX_BRANCHES}개까지 만들 수 있어요.
				</p>
			)}
		</section>
	)
}

export default BranchEditorSection

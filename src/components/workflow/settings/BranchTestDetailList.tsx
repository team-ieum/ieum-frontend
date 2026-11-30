import { Check, TriangleAlert, X } from 'lucide-react'
import { useId } from 'react'
import { cn } from '@/utils/cn'
import type { BranchTestDetailView } from '@/utils/workflow/branchTestDetail'

type BranchTestDetailListProps = {
	detail: BranchTestDetailView
}

/** 분기 노드 테스트의 판단 근거. 고른 갈래, 값을 못 읽은 조건 경고, 갈래·조건별 통과 여부와 실제 비교값을 보여 준다. */
const BranchTestDetailList = ({ detail }: BranchTestDetailListProps) => {
	const titleId = useId()
	const pickedSummary =
		detail.pickedNames.length > 0
			? `고른 갈래: ${detail.pickedNames.join(', ')}`
			: '맞은 갈래가 없어 여기서 멈췄어요. 뒤 단계는 실행하지 않아요.'

	return (
		<section aria-labelledby={titleId} className='flex flex-col gap-2'>
			<h4 id={titleId} className='m-0 typo-caption1_bold text-main-deep-blue'>
				판단 근거
			</h4>
			<p className='m-0 typo-caption1_semibold text-neutral-700'>{pickedSummary}</p>
			{detail.warnings.length > 0 ? (
				<ul aria-label='판단 경고' className='m-0 flex list-none flex-col gap-1 rounded-lg bg-warning-100 px-3 py-2'>
					{detail.warnings.map(warning => (
						<li key={warning} className='flex items-start gap-1.5 typo-caption1_semibold text-warning-700'>
							<TriangleAlert size={13} aria-hidden='true' className='mt-0.5 shrink-0' />
							<span className='min-w-0 break-words'>{warning}</span>
						</li>
					))}
				</ul>
			) : null}
			<ol className='m-0 flex list-none flex-col gap-1.5 p-0'>
				{detail.branches.map(branch => (
					<li
						key={branch.key}
						aria-label={`${branch.name} 갈래`}
						className={cn(
							'flex flex-col gap-1 rounded-lg border px-2.5 py-2',
							branch.isPicked ? 'border-node-green bg-success-100' : 'border-neutral-200 bg-neutral-white'
						)}
					>
						<div className='flex items-center gap-1.5'>
							<span className='min-w-0 flex-1 truncate typo-caption1_bold text-neutral-800'>{branch.name}</span>
							<span
								className={cn(
									'shrink-0 rounded-md px-1.5 py-0.5 typo-caption3_bold',
									branch.matched ? 'bg-success-200 text-node-green' : 'bg-neutral-100 text-neutral-600'
								)}
							>
								{branch.matched ? '맞음' : '안 맞음'}
							</span>
							{branch.isPicked ? (
								<span className='shrink-0 rounded-md bg-main-light-blue px-1.5 py-0.5 typo-caption3_bold text-main-deep-blue'>
									고름
								</span>
							) : null}
						</div>
						<ul className='m-0 flex list-none flex-col gap-0.5 p-0'>
							{branch.rules.map((rule, index) => (
								<li
									// 조건에는 고유 id가 없고 응답마다 목록을 통째로 다시 그린다.
									key={index}
									className='flex items-start gap-1.5 typo-caption2_regular text-neutral-700'
								>
									{rule.passed ? (
										<Check size={12} aria-label='통과' className='mt-0.5 shrink-0 text-node-green' />
									) : (
										<X size={12} aria-label='통과 못 함' className='mt-0.5 shrink-0 text-danger-700' />
									)}
									<span className='min-w-0 break-all'>
										<q>{rule.left}</q> {rule.operatorLabel}
										{rule.right === undefined ? null : (
											<>
												{' '}
												<q>{rule.right}</q>
											</>
										)}
									</span>
								</li>
							))}
						</ul>
					</li>
				))}
			</ol>
		</section>
	)
}

export default BranchTestDetailList

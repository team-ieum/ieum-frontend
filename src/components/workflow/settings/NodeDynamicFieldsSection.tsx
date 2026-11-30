import { RotateCw, X } from 'lucide-react'
import { useId } from 'react'
import { Link } from 'react-router'
import SkeletonPulse from '@/components/common/SkeletonPulse'
import NodeSettingsField from '@/components/workflow/settings/NodeSettingsField'
import WorkflowValidationIssueList from '@/components/workflow/WorkflowValidationIssueList'
import { useNodeDynamicFields } from '@/hooks/workflow/useNodeDynamicFields'
import type { NodeCatalogInputField } from '@/types/nodeCatalog'
import type { NodeOptionNames } from '@/types/nodeOptions'
import type { NodeReferenceSource } from '@/types/nodeReference'
import type { WorkflowValidationErrorDto } from '@/types/workflowValidation'
import { cn } from '@/utils/cn'
import { isRequiredFieldMissing } from '@/utils/workflow/nodeFieldValue'
import type { NodeDynamicFieldsSource } from '@/utils/workflow/nodeDynamicFields'

const SKELETON_FIELD_COUNT = 2
const ACTION_BUTTON_CLASS =
	'inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 typo-caption1_semibold text-main-deep-blue hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-main-blue disabled:opacity-60'

type NodeDynamicFieldsSectionProps = {
	/** `fieldsSource`가 있는 dict 칸 */
	field: NodeCatalogInputField
	dynamicFields: NodeDynamicFieldsSource
	value: unknown
	/** 저장된 안쪽 key별 칸 이름 */
	names?: NodeOptionNames
	references?: NodeReferenceSource
	/** 이 칸과 그 아래 경로에 붙은 서버 검사 오류 */
	validationErrors?: WorkflowValidationErrorDto[]
	/** 안쪽 key 하나의 값을 바꾼다. `value`가 `undefined`면 지운다. `title`은 그 안쪽 칸 이름이다. */
	onChange: (key: string, value: unknown, title?: string) => void
}

/**
 * 동적 칸(`fieldsSource`). 안쪽 칸 목록을 서버에서 받아 안쪽 칸마다 공통 설정 칸으로 그린다.
 * 목록에 없는 저장값은 따로 보여 주고 지울 수 있게 한다(실행은 그 key로 계속 쓴다).
 */
const NodeDynamicFieldsSection = ({
	field,
	dynamicFields,
	value,
	names,
	references,
	validationErrors = [],
	onChange,
}: NodeDynamicFieldsSectionProps) => {
	const titleId = useId()
	const { status, blockedMessage, errorNotice, fields, orphans, groupValidationErrors, isRefreshing, refresh } =
		useNodeDynamicFields({ field, dynamicFields, value, names, validationErrors })

	const renderBody = () => {
		if (status === 'blocked') return <p className='m-0 typo-caption1_regular text-neutral-500'>{blockedMessage}</p>
		if (status === 'loading') {
			return (
				<div role='status' aria-label={`${field.title} 칸 불러오는 중`} aria-busy='true' className='flex flex-col gap-2'>
					{Array.from({ length: SKELETON_FIELD_COUNT }, (_, index) => (
						<SkeletonPulse key={index} className='h-8 w-full rounded-lg bg-neutral-200' />
					))}
				</div>
			)
		}
		if (status === 'ready' && fields.length === 0) {
			return <p className='m-0 typo-caption1_regular text-neutral-500'>채울 칸이 없어요.</p>
		}
		return (
			<div className='flex flex-col gap-3 border-l-2 border-neutral-200 pl-3'>
				{fields.map(item => (
					<NodeSettingsField
						key={item.field.key}
						field={item.field}
						value={item.value}
						references={references}
						validationErrors={item.validationErrors}
						onChange={next => onChange(item.field.key, next, item.field.title)}
					/>
				))}
			</div>
		)
	}

	return (
		<section aria-labelledby={titleId} className='flex flex-col gap-1.5'>
			<div className='flex min-h-7 items-center gap-1.5'>
				<h3 id={titleId} className='m-0 min-w-0 flex-1 truncate typo-body3_semibold text-main-deep-blue'>
					{field.title}
					{field.required ? <span className='ml-1 typo-caption2_semibold text-danger-600'>필수</span> : null}
				</h3>
				{status === 'ready' ? (
					<button
						type='button'
						onClick={refresh}
						disabled={isRefreshing}
						aria-label={`${field.title} 칸 다시 불러오기`}
						className={ACTION_BUTTON_CLASS}
					>
						<RotateCw
							size={12}
							aria-hidden='true'
							className={cn(isRefreshing && 'animate-spin motion-reduce:animate-none')}
						/>
						{isRefreshing ? '불러오는 중…' : '다시 불러오기'}
					</button>
				) : null}
			</div>
			{field.description ? <p className='m-0 typo-caption1_regular text-neutral-500'>{field.description}</p> : null}
			{errorNotice ? (
				<div role='alert' className='flex flex-col items-start gap-1.5 typo-caption1_regular text-neutral-600'>
					<p className='m-0'>{errorNotice.message}</p>
					{errorNotice.action === 'connect' ? (
						<Link
							to='/inter-setting'
							className='typo-caption1_semibold text-main-deep-blue underline underline-offset-2'
						>
							통합 설정 열기
						</Link>
					) : (
						<button type='button' onClick={refresh} disabled={isRefreshing} className={ACTION_BUTTON_CLASS}>
							{isRefreshing ? '불러오는 중…' : '다시 시도'}
						</button>
					)}
				</div>
			) : null}
			{renderBody()}
			{isRequiredFieldMissing(field, value) ? (
				<p className='m-0 typo-caption1_semibold text-warning-700'>
					필수 칸이 비어 있어요. 채우지 않으면 실행할 수 없어요.
				</p>
			) : null}
			{orphans.length > 0 ? (
				<div className='flex flex-col gap-1.5 rounded-lg bg-neutral-100 px-3 py-2'>
					<p className='m-0 typo-caption1_semibold text-neutral-700'>
						{status === 'ready' ? '목록에 없는 칸' : '저장된 값'}
					</p>
					<p className='m-0 typo-caption1_regular text-neutral-500'>
						{status === 'ready'
							? '지금 목록에 없지만 저장돼 있어 실행 때 그대로 쓰여요. 필요 없으면 지워 주세요.'
							: '칸 목록을 불러오지 못해 저장된 값만 보여 줘요.'}
					</p>
					<ul className='m-0 flex list-none flex-col gap-1 p-0'>
						{orphans.map(orphan => (
							<li key={orphan.key} className='flex items-center gap-2'>
								<span className='min-w-0 flex-1 truncate typo-caption1_regular text-neutral-700'>
									{orphan.text}
								</span>
								<button
									type='button'
									onClick={() => onChange(orphan.key, undefined)}
									aria-label={`${orphan.label} 값 지우기`}
									className='grid size-7 shrink-0 place-items-center rounded-md text-neutral-500 hover:bg-neutral-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-main-blue'
								>
									<X size={14} aria-hidden='true' />
								</button>
							</li>
						))}
					</ul>
				</div>
			) : null}
			<WorkflowValidationIssueList errors={groupValidationErrors} />
		</section>
	)
}

export default NodeDynamicFieldsSection

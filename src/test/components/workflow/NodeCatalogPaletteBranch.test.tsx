import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import NodeCatalogPalette from '@/components/workflow/NodeCatalogPalette'
import { branchIfEntryFixture } from '@/mocks/fixtures/nodeCatalog'
import { server } from '@/mocks/server'
import { createTestQueryClient } from '@/test/createTestQueryClient'

describe('NodeCatalogPalette 분기 노드 프리셋', () => {
	it('조건 분기 앱에 조건이 맞을 때만 계속 프리셋을 함께 보여 주고 고르면 멈추기 설정 항목을 넘긴다', async () => {
		const user = userEvent.setup()
		server.use(
			http.get('*/api/v1/nodes/catalog', () =>
				HttpResponse.json({ success: true, message: 'OK', code: 'OK', data: { entries: [branchIfEntryFixture] } })
			)
		)
		const onSelect = vi.fn()
		render(
			<QueryClientProvider client={createTestQueryClient()}>
				<NodeCatalogPalette mode='next' onSelect={onSelect} onClose={vi.fn()} />
			</QueryClientProvider>
		)

		const palette = screen.getByRole('complementary', { name: '다음 노드 추가' })
		await user.click(await within(palette).findByRole('button', { name: /^조건 분기\s*2개$/ }))
		expect(within(palette).getByRole('button', { name: /^조건 분기/ })).toBeInTheDocument()
		await user.click(within(palette).getByRole('button', { name: /^조건이 맞을 때만 계속/ }))

		expect(onSelect).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				id: 'branch.if',
				title: '조건이 맞을 때만 계속',
				fixed: expect.objectContaining({
					config: expect.objectContaining({
						otherwise: 'stop',
						branches: [expect.objectContaining({ name: '맞을 때' })],
					}),
				}),
			})
		)
	})
})

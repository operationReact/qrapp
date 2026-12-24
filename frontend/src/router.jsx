import { createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
import NotFoundPage from '@/components/shared/NotFoundPage'

export const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
  defaultNotFoundComponent: NotFoundPage,
})

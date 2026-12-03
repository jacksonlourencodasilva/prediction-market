'use client'

import dynamic from 'next/dynamic'
import { XIcon } from 'lucide-react'

import type { Event, Market, Outcome } from '@/types'

import { Button } from '@/components/ui/button'
import { useIsMobile } from '@/hooks/useIsMobile'
import { useOrder } from '@/stores/useOrder'

const EventBetPanel = dynamic(() => import('@/app/[locale]/(platform)/event/[slug]/_components/EventBetPanel'), {
  ssr: false,
  loading: () => null,
})

interface EventMobileOrderPanelSlotProps {
  event: Event
  initialMarket: Market | null
  initialOutcome: Outcome | null
}

export default function EventMobileOrderPanelSlot({
  event,
  initialMarket,
  initialOutcome,
}: EventMobileOrderPanelSlotProps) {
  const isMobile = useIsMobile()
  const isOpen = useOrder((state) => state.isMobileOrderPanelOpen)
  const setIsOpen = useOrder((state) => state.setIsMobileOrderPanelOpen)

  if (!isMobile) {
    return null
  }

  return (
    <>
      {!isOpen && (
        <div className="fixed inset-x-0 bottom-16 z-40 px-4 lg:hidden">
          <Button className="w-full shadow-lg" onClick={() => setIsOpen(true)}>
            Apostar
          </Button>
        </div>
      )}

      {isOpen && (
        <div className="fixed inset-0 z-60 flex items-end bg-black/50 lg:hidden" onClick={() => setIsOpen(false)}>
          <div
            className="max-h-[85vh] w-full overflow-y-auto rounded-t-2xl bg-background p-3 pb-6"
            onClick={(clickEvent) => clickEvent.stopPropagation()}
          >
            <div className="mb-2 flex justify-end">
              <Button size="icon" variant="ghost" aria-label="Fechar" onClick={() => setIsOpen(false)}>
                <XIcon className="size-4" />
              </Button>
            </div>
            <EventBetPanel event={event} initialMarket={initialMarket} initialOutcome={initialOutcome} />
          </div>
        </div>
      )}
    </>
  )
}

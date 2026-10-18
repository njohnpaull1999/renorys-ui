'use client'

import { PageHeader } from '@/components/shared/page-header'

/**
 * Training Materials: short videos of RENORYS tasks.
 *
 * Files live in public/training/v1/ (a versioned folder, cached for a year by
 * next.config.mjs); a changed video goes into a new folder. Add a video here
 * and a matching entry under "Training Materials" in both nav-configs.
 */
export const TRAINING_VIDEOS = [
  {
    id: 'training-create-workspace',
    title: 'Create a workspace',
    description:
      'How to request a governed workspace: choose the type, answer the guided questions, review the live summary and submit for approval.',
    src: '/training/v1/create-workspace.mp4',
    width: 1440,
    height: 620,
  },
] as const

export type TrainingVideoId = (typeof TRAINING_VIDEOS)[number]['id']

export function TrainingVideoPage({ id }: { id: TrainingVideoId }) {
  const video = TRAINING_VIDEOS.find((v) => v.id === id)!
  return (
    <div className="flex-1 overflow-auto">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-6 md:px-8">
        <PageHeader title={video.title} description={video.description} />
        <section
          aria-label={video.title}
          className="overflow-hidden rounded-xl border border-border/70 bg-card shadow-xs"
        >
          {/* No autoplay: it starts when the viewer presses play. */}
          <video
            key={video.src}
            src={video.src}
            controls
            preload="metadata"
            playsInline
            width={video.width}
            height={video.height}
            className="h-auto w-full bg-black"
            data-testid="training-video"
          >
            Your browser can&apos;t play this video. <a href={video.src}>Download it</a> instead.
          </video>
        </section>
      </div>
    </div>
  )
}

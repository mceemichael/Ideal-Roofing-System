import { defineCliConfig } from 'sanity/cli'

export default defineCliConfig({
  api: {
    projectId: process.env.SANITY_STUDIO_PROJECT_ID || 't7v0sjij',
    dataset: process.env.SANITY_STUDIO_DATASET || 'production',
  },
  // `npm run deploy` in this folder publishes to https://ideal-roofing-system.sanity.studio
  studioHost: 'ideal-roofing-system',
})

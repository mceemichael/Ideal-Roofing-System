import Container from './Container'

export function PageHeader({
  title,
  description,
  children,
  asHeading = 'h2',
}: {
  title: string
  description?: string | null
  children?: React.ReactNode
  asHeading?: 'h1' | 'h2'
}) {
  const Heading = asHeading
  return (
    <div className="border-b border-white/20">
      <Container className="py-10 text-center sm:py-14">
        {/* H2, not H1 — the site's single H1 lives in the header (see
            Header.tsx). /stone-coated-pricelist/ is the exception: its
            page heading is the H1. */}
        <Heading className="text-3xl font-bold leading-tight text-white sm:text-4xl">
          {title}
        </Heading>
        {description ? (
          <p className="mx-auto mt-3 max-w-2xl text-base leading-relaxed text-white/85">
            {description}
          </p>
        ) : null}
        {children}
      </Container>
    </div>
  )
}

export default PageHeader

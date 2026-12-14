interface TitlePageProps {
    title: string
    subtitle: string
}

function TitlePage({ title, subtitle }: Readonly<TitlePageProps>) {
    return (
        <div className="flex items-start pb-4">
            <div>
                <h1 className="text-heading-1 text-ink">{title}</h1>
                <p className="text-body-sm text-ink-muted">{subtitle}</p>
            </div>
        </div>
    )
}

export { TitlePage }

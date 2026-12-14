function TransitionPage({ children }: React.ComponentProps<'div'>) {
    return (
        <div className="flex h-full flex-col overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-700">
            {children}
        </div>
    )
}

export { TransitionPage }

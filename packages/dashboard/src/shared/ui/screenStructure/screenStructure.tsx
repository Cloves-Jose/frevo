function ScreenStructure({ className, children, ...props }: React.ComponentProps<'div'>) {
    return (
        <div data-slot="screen-structure" className="h-full w-full py-2 pr-1" {...props}>
            <div data-slot="screen-structure-panel" className="flex flex-col h-full w-full border rounded-md shadow-lg">
                <div className="pl-6 pr-6 pt-6">
                    {children}
                </div>
            </div>
        </div>
    )
}

export { ScreenStructure }

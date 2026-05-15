export const metadata = {
  title: 'FleetGuard AI - Predictive Maintenance Dashboard',
  description: 'Real-time fleet monitoring and predictive maintenance platform for rental agencies',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <body style={{ margin: 0, padding: 0 }}>{children}</body>
    </html>
  )
}

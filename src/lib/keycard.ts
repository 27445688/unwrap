/** 画一张钥匙卡（账号名 + 恢复码），返回 PNG 的 data URL。用户把它存进相册，忘记密码时凭它找回账号 */
export function drawKeyCard(name: string, recoveryCode: string): string {
  const W = 1000
  const H = 620
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d')!
  const sans = "system-ui, -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif"

  const night = g.createLinearGradient(0, 0, W, H)
  night.addColorStop(0, '#071826')
  night.addColorStop(1, '#0d2a2c')
  g.fillStyle = night
  g.fillRect(0, 0, W, H)
  // 几点雪
  g.fillStyle = 'rgba(255, 255, 255, 0.5)'
  for (let i = 0; i < 70; i++) {
    g.globalAlpha = 0.15 + ((i * 37) % 50) / 100
    g.beginPath()
    g.arc((i * 149) % W, (i * 97) % H, 1 + (i % 3), 0, Math.PI * 2)
    g.fill()
  }
  g.globalAlpha = 1
  g.strokeStyle = '#e9c46a'
  g.lineWidth = 3
  g.beginPath()
  g.roundRect(24, 24, W - 48, H - 48, 28)
  g.stroke()

  const gold = g.createLinearGradient(0, 70, 0, 150)
  gold.addColorStop(0, '#fbe9b7')
  gold.addColorStop(1, '#d9a441')
  g.fillStyle = gold
  g.font = "italic 72px 'DM Serif Display', serif"
  g.fillText('Unwrap', 72, 138)
  g.font = `600 34px 'Unwrap Title', ${sans}`
  g.fillText('拆封日 · 钥匙卡', 340, 132)

  const row = (label: string, value: string, y: number, font: string) => {
    g.fillStyle = 'rgba(245, 242, 234, 0.6)'
    g.font = `26px ${sans}`
    g.fillText(label, 72, y)
    g.fillStyle = '#f5f2ea'
    g.font = font
    // 账号名可能很长，放不下就整体压窄
    g.fillText(value, 72, y + 62, W - 144)
  }
  row('账号名', name, 232, `600 52px ${sans}`)
  row('恢复码', recoveryCode, 372, "56px 'DM Serif Display', ui-monospace, monospace")

  g.fillStyle = 'rgba(245, 242, 234, 0.6)'
  g.font = `24px ${sans}`
  g.fillText('忘记密码时，凭账号名和恢复码可以重设密码。请自己保存，不要发给别人。', 72, 520, W - 144)
  g.fillText(`${window.location.host}　·　${new Date().toLocaleDateString('zh-CN')}`, 72, 560)
  return canvas.toDataURL('image/png')
}

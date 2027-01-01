Add-Type -AssemblyName System.Drawing
foreach ($size in @(192, 512)) {
  $bitmap = [System.Drawing.Bitmap]::new($size, $size)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $graphics.Clear([System.Drawing.Color]::FromArgb(36, 89, 191))
  $font = [System.Drawing.Font]::new('Arial', [single]($size * 0.56), [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $format = [System.Drawing.StringFormat]::new()
  $format.Alignment = [System.Drawing.StringAlignment]::Center
  $format.LineAlignment = [System.Drawing.StringAlignment]::Center
  $rect = [System.Drawing.RectangleF]::new(0, 0, $size, $size)
  $graphics.DrawString('T', $font, [System.Drawing.Brushes]::White, $rect, $format)
  $bitmap.Save((Join-Path (Join-Path $PSScriptRoot '..\public') "icon-$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $format.Dispose(); $font.Dispose(); $graphics.Dispose(); $bitmap.Dispose()
}

import { describe, expect, it, vi } from 'vitest'
import { manifestLogo, parseRegPackages, pickLogoFile } from '../../src/main/tracking/webAppIcons'

vi.mock('electron', () => ({ app: {}, nativeImage: {} }))

const KEY =
  'HKEY_CURRENT_USER\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\Repository\\Packages'

const REG_OUTPUT = [
  '',
  `${KEY}\\4DF9E0F8.Netflix_7.0.8.0_neutral__abc123`,
  '    PackageSid    REG_BINARY    010800000000000F02',
  '    PackageRootFolder    REG_SZ    C:\\Program Files\\WindowsApps\\4DF9E0F8.Netflix_7.0.8.0_neutral__abc123',
  '    DisplayName    REG_SZ    Netflix',
  '    PackageID    REG_SZ    4DF9E0F8.Netflix_7.0.8.0_neutral__abc123',
  '',
  `${KEY}\\4DF9E0F8.Netflix_7.0.8.0_neutral__abc123\\App`,
  '    DisplayName    REG_SZ    Not a package',
  '    PackageRootFolder    REG_SZ    C:\\Nowhere',
  '',
  `${KEY}\\Microsoft.FilePicker_10.0.1.0_neutral__def456`,
  '    PackageRootFolder    REG_SZ    C:\\Windows\\FilePicker',
  '    DisplayName    REG_SZ    @{Microsoft.FilePicker?ms-resource://FilePicker/Resources/Name}',
  '',
  `${KEY}\\Contoso.Clips_1.0.0.0_x64__ghi789`,
  '    PackageRootFolder    REG_SZ    C:\\Program Files\\WindowsApps\\Contoso.Clips',
  '    DisplayName    REG_SZ    ms-resource:Clips/AppName',
  '',
  `${KEY}\\SpotifyAB.SpotifyMusic_1.2.3.0_x86__jkl012`,
  '    DisplayName    REG_SZ    Spotify Music ',
  '    PackageRootFolder    REG_SZ    C:\\Program Files\\WindowsApps\\SpotifyAB.SpotifyMusic_1.2.3.0_x86__jkl012',
  '',
  `${KEY}\\Broken.NoRoot_1.0.0.0_x64__mno345`,
  '    DisplayName    REG_SZ    No Root'
].join('\r\n')

describe('parseRegPackages', () => {
  it('reads each package with a plain display name and its folder', () => {
    expect(parseRegPackages(REG_OUTPUT)).toEqual([
      {
        fullName: '4DF9E0F8.Netflix_7.0.8.0_neutral__abc123',
        displayName: 'Netflix',
        root: 'C:\\Program Files\\WindowsApps\\4DF9E0F8.Netflix_7.0.8.0_neutral__abc123'
      },
      {
        fullName: 'SpotifyAB.SpotifyMusic_1.2.3.0_x86__jkl012',
        displayName: 'Spotify Music',
        root: 'C:\\Program Files\\WindowsApps\\SpotifyAB.SpotifyMusic_1.2.3.0_x86__jkl012'
      }
    ])
  })

  it('merges one query per value by package', () => {
    const names = [`${KEY}\\Spotify_1_x64__a`, '    DisplayName    REG_SZ    Spotify'].join('\r\n')
    const roots = [
      `${KEY}\\Spotify_1_x64__a`,
      '    PackageRootFolder    REG_SZ    C:\\Apps\\Spotify'
    ].join('\r\n')
    expect(parseRegPackages(names, roots)).toEqual([
      { fullName: 'Spotify_1_x64__a', displayName: 'Spotify', root: 'C:\\Apps\\Spotify' }
    ])
  })

  it('copes with nothing to read', () => {
    expect(parseRegPackages('')).toEqual([])
    expect(parseRegPackages('ERROR: The system was unable to find the key.')).toEqual([])
  })
})

describe('manifestLogo', () => {
  it('finds the small logo on the visual elements', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
<Package>
  <Properties><Logo>Images\\StoreLogo.png</Logo></Properties>
  <Applications>
    <Application Id="App">
      <uap:VisualElements DisplayName="Netflix" BackgroundColor="transparent"
        Square150x150Logo="Images\\Square150x150Logo.png" Square44x44Logo="Images\\Square44x44Logo.png">
        <uap:DefaultTile Wide310x150Logo="Images\\Wide310x150Logo.png" />
      </uap:VisualElements>
    </Application>
  </Applications>
</Package>`
    expect(manifestLogo(xml)).toBe('Images\\Square44x44Logo.png')
  })

  it('returns null without one', () => {
    expect(manifestLogo('<Package><uap:VisualElements DisplayName="Spotify" /></Package>')).toBe(
      null
    )
  })
})

describe('pickLogoFile', () => {
  const base = 'Square44x44Logo.png'
  const variants = (...names: string[]): string[] => [
    'Square150x150Logo.scale-100.png',
    'StoreLogo.png',
    ...names
  ]

  it('prefers a transparent 32px icon', () => {
    const files = variants(
      'Square44x44Logo.altform-lightunplated_targetsize-32.png',
      'Square44x44Logo.targetsize-32.png',
      'Square44x44Logo.targetsize-32_altform-unplated.png',
      'Square44x44Logo.scale-100.png',
      'Square44x44Logo.png'
    )
    expect(pickLogoFile(base, files)).toBe('Square44x44Logo.targetsize-32_altform-unplated.png')
  })

  it('takes the plated 32px icon over the light-theme one', () => {
    const files = variants(
      'Square44x44Logo.altform-lightunplated_targetsize-32.png',
      'Square44x44Logo.targetsize-32.png'
    )
    expect(pickLogoFile(base, files)).toBe('Square44x44Logo.targetsize-32.png')
  })

  it('falls back to the size nearest 32', () => {
    const files = variants(
      'Square44x44Logo.targetsize-16.png',
      'Square44x44Logo.targetsize-256.png',
      'Square44x44Logo.altform-unplated_targetsize-48.png',
      'Square44x44Logo.targetsize-36.png',
      'Square44x44Logo.scale-100.png'
    )
    expect(pickLogoFile(base, files)).toBe('Square44x44Logo.targetsize-36.png')
  })

  it('then to scale-100, then to the plain file', () => {
    expect(
      pickLogoFile(
        base,
        variants(
          'Square44x44Logo.targetsize-256.png',
          'Square44x44Logo.scale-200.png',
          'Square44x44Logo.scale-100.png',
          'Square44x44Logo.png'
        )
      )
    ).toBe('Square44x44Logo.scale-100.png')
    expect(
      pickLogoFile(base, variants('Square44x44Logo.scale-200.png', 'square44x44logo.png'))
    ).toBe('square44x44logo.png')
  })

  it('skips high-contrast art and other logos', () => {
    expect(
      pickLogoFile(base, variants('Square44x44Logo.targetsize-32_contrast-black.png', 'Logo.png'))
    ).toBe(null)
  })
})

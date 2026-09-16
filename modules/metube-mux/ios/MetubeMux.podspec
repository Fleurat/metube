Pod::Spec.new do |s|
  s.name           = 'MetubeMux'
  s.version        = '1.0.0'
  s.summary        = 'MeTube: merge DASH video+audio into MP4 without re-encoding'
  s.description    = 'Container-level mux and concat helpers for MeTube downloads.'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = {
    :ios => '16.4',
    :tvos => '16.4'
  }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end

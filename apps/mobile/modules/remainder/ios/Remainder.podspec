Pod::Spec.new do |s|
 s.name = 'Remainder'
 s.version = '1.0.0'
 s.summary = 'Practice Live Activity and alarms'
 s.description = s.summary
 s.author = 'The Remainder'
 s.homepage = 'https://theremainder.app'
 s.license = { :type => 'Proprietary' }
 s.platforms = { :ios => '16.4' }
 s.source = { :path => '.' }
 s.static_framework = true
 s.dependency 'ExpoModulesCore'
 s.source_files = '*.swift'
 s.swift_version = '5.9'
end

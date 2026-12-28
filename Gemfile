source 'https://rubygems.org'

# Use the same Ruby version locally and in CI.
ruby file: '.ruby-version'

# Match the CocoaPods version used by ios/Podfile.lock.
gem 'cocoapods', '1.17.0'
# Preserve the existing ActiveSupport compatibility exclusion.
gem 'activesupport', '>= 6.1.7.5', '!= 7.1.0'
gem 'xcodeproj', '>= 1.28.1'
gem 'concurrent-ruby', '< 1.3.4'

# Ruby 3.4.0 has removed some libraries from the standard library.
gem 'bigdecimal'
gem 'logger'
gem 'benchmark'
gem 'mutex_m'
gem 'nkf'

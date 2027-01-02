require_relative "hotwire/version"
require_relative "hotwire/cdn"
require_relative "hotwire/dev"
require_relative "hotwire/helpers"
require_relative "hotwire/return_to"
require_relative "hotwire/engine" if defined?(Rails::Engine)

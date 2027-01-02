class ApplicationController < ActionController::Base
  include Pagy::Method

  layout :resolve_layout

  private

  def resolve_layout
    user_signed_in? && current_user.layout == "sidebar" ? "sidebar" : "topbar"
  end
  # Only allow modern browsers supporting webp images, web push, badges, import maps, CSS nesting, and CSS :has.
  allow_browser versions: :modern

  # Changes to the importmap will invalidate the etag for HTML responses
  stale_when_importmap_changes
end

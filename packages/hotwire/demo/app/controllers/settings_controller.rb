class SettingsController < ApplicationController
  before_action :authenticate_user!

  # The switch in the settings menu sends the theme, which is saved for the signed-in person.
  def update_theme
    return head(422) unless %w[light dark].include?(params[:theme])

    head current_user.update_attribute(:theme, params[:theme]) ? 204 : 422
  end

  # The layout is saved for the signed-in person as well.
  def toggle_layout
    current_user.update_attribute(:layout, current_user.layout == "sidebar" ? "topbar" : "sidebar")
    redirect_back(fallback_location: respond_to?(:root_path) ? root_path : "/")
  end
end

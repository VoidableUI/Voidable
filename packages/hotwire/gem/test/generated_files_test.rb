require "minitest/autorun"
require "erb"

# The files the generators copy into an application.
class GeneratedFilesTest < Minitest::Test
  GEM = File.expand_path("..", __dir__)
  TEMPLATES = File.join(GEM, "lib/generators/voidable/install/templates")
  STYLESHEETS = Dir[File.join(TEMPLATES, "*.css")].sort
  DEMOS = { "demo" => "app/assets/stylesheets", "demo-vite" => "app/javascript" }.freeze

  def selectors(file)
    File.read(file).gsub(%r{/\*.*?\*/}m, "").scan(/([^{};]+)\{/).flatten.reject { |s| s.strip.start_with?("@") }
        .flat_map { |s| s.split(",") }.map(&:strip)
  end

  # The copied stylesheets are in no cascade layer, so a rule for bare elements beats every rule of the theme:
  # `* { padding: 0 }` took the padding from all components.
  def test_the_stylesheets_style_only_the_page_and_their_own_classes
    refute_empty STYLESHEETS
    STYLESHEETS.each do |file|
      bare = selectors(file).reject { |s| s.include?(".") || %w[:root html body].include?(s) }
      assert_empty bare, "#{File.basename(file)} has selectors without a class"
    end
  end

  def test_the_demos_hold_the_same_stylesheets
    DEMOS.each do |demo, dir|
      STYLESHEETS.each do |file|
        copy = File.join(GEM, "..", demo, dir, File.basename(file))
        assert_equal File.read(file), File.read(copy), "#{demo}/#{dir}/#{File.basename(file)} differs from the template"
      end
    end
  end

  def test_the_demos_hold_the_same_script_and_menus
    { "voidable-layout.js" => { "demo" => "app/assets/javascripts", "demo-vite" => "app/javascript" },
      "_settings_menu.html.erb" => { "demo" => "app/views/layouts", "demo-vite" => "app/views/layouts" },
      "_sidebar_nav.html.erb" => { "demo" => "app/views/layouts", "demo-vite" => "app/views/layouts" },
      "_menu_drawer.html.erb" => { "demo" => "app/views/layouts", "demo-vite" => "app/views/layouts" } }.each do |name, copies|
      copies.each do |demo, dir|
        assert_equal File.read(File.join(TEMPLATES, name)), File.read(File.join(GEM, "..", demo, dir, name)), "#{demo}/#{dir}/#{name} differs from the template"
      end
    end
  end

  # Without a saved theme the page follows the system, so no layout may name one itself.
  def test_every_layout_writes_the_saved_theme_and_no_other
    layouts = Dir[File.join(TEMPLATES, "*.html.erb.tt")]
    assert_equal 4, layouts.size
    layouts.each do |file|
      html = File.read(file)[/^<html.*$/]
      assert_equal '<html lang="en"<%% if voidable_saved_theme %> data-theme="<%%= voidable_saved_theme %>"<%% end %>>', html, File.basename(file)
    end
  end

  def settings_controller(devise:, switching:)
    context = Object.new
    context.define_singleton_method(:devise_user?) { devise }
    context.define_singleton_method(:switching?) { switching }
    ERB.new(File.read(File.join(TEMPLATES, "settings_controller.rb.tt")), trim_mode: "-").result(context.instance_eval { binding })
  end

  def test_settings_are_saved_with_the_signed_in_person
    both = settings_controller(devise: true, switching: true)
    assert_includes both, "before_action :authenticate_user!"
    assert_includes both, "%w[light dark].include?(params[:theme])"
    assert_includes both, "current_user.update_attribute(:layout"
    refute_match(/session|cookies/, both)
    refute_includes settings_controller(devise: true, switching: false), "toggle_layout"
    # Nobody to save for.
    alone = settings_controller(devise: false, switching: true)
    refute_match(/current_user|update_theme|cookies/, alone)
    assert_includes alone, "session[:layout]"
  end

  Attribute = Struct.new(:column_name, :type) do
    def human_name = column_name.capitalize
    def password_digest? = false
    def attachment? = false
    def attachments? = false
  end

  def test_the_partial_writes_a_boolean_as_yes_or_no
    context = Object.new
    context.define_singleton_method(:attributes) { [Attribute.new("name", :string), Attribute.new("active", :boolean)] }
    context.define_singleton_method(:singular_name) { "sample" }
    template = File.read(File.join(GEM, "lib/templates/erb/scaffold/partial.html.erb.tt"))
    partial = ERB.new(template, trim_mode: "-").result(context.instance_eval { binding })
    assert_includes partial, "<%= sample.active ? 'Yes' : 'No' %>"
    assert_includes partial, "<%= sample.name %>"
  end
end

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

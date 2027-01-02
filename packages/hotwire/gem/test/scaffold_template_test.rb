require "minitest/autorun"
require "erb"

# The scaffold's index template, filled in with stand-ins for what Rails' generator gives it.
class ScaffoldTemplateTest < Minitest::Test
  TEMPLATE = File.expand_path("../lib/templates/erb/scaffold/index.html.erb.tt", __dir__)

  Attribute = Struct.new(:column_name, :type) do
    def human_name = column_name.capitalize
    def password_digest? = false
    def attachment? = false
    def attachments? = false
  end

  # Strings as the template uses them, without ActiveSupport.
  class Name < String
    def pluralize = Name.new("#{self}s")
    def downcase = Name.new(super)
  end

  class Generator
    def attributes = [Attribute.new("name", :string), Attribute.new("active", :boolean)]
    def human_name = Name.new("Sample")
    def singular_table_name = "sample"
    def plural_table_name = "samples"
    def index_helper(type:) = "samples_#{type}"
    def new_helper(type:) = "new_sample_#{type}"
    def edit_helper(type:) = "edit_sample_#{type}"
    def model_resource_name(name = "sample", prefix: "") = "#{prefix}#{name}"
    def render(source) = ERB.new(source, trim_mode: "-").result(binding)
  end

  def setup
    @page = Generator.new.render(File.read(TEMPLATE))
  end

  def test_editing_passes_on_the_page_to_go_back_to
    assert_includes @page, 'data-close-href="<%= polymorphic_path(@sample, return_to: voidable_return_to) %>"'
    assert_includes @page, 'href="<%= edit_polymorphic_path(@sample, return_to: voidable_return_to) %>"'
    sources = Dir[File.expand_path("../lib/templates/**/*.tt", __dir__)].to_h { |f| [File.basename(f), File.read(f)] }
    assert_includes sources["_form.html.erb.tt"], "hidden_field_tag :return_to, voidable_return_to"
    assert_includes sources["controller.rb.tt"], "return_to: voidable_return_to"
    # Anybody can write the parameter, so only the checked one is used.
    sources.each { |name, source| refute_includes source, "params[:return_to]", name }
  end

  def test_a_boolean_is_a_plain_word_in_the_table
    assert_includes @page, "<td><%= sample.active ? 'Yes' : 'No' %></td>"
  end

  def test_a_boolean_is_a_plain_word_in_the_details
    assert_includes @page, %(<dd class="detail-value"><%= @sample.active ? 'Yes' : 'No' %></dd>)
  end

  def test_no_value_is_drawn_as_a_badge
    refute_includes @page, "void-badge"
  end
end

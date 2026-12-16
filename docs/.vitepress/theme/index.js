import DefaultTheme from 'vitepress/theme'
import Layout from './Layout.vue'
import DocSnippet from './DocSnippet.vue'
import MigrationResults from './MigrationResults.vue'
import Home from './Home.vue'
import './handbook.css'

export default {
  extends: DefaultTheme,
  Layout,
  enhanceApp({ app }) {
    app.component('DocSnippet', DocSnippet)
    app.component('MigrationResults', MigrationResults)
    app.component('HandbookHome', Home)
  }
}
